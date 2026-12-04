import { NextResponse } from "next/server";
import { Session } from "next-auth";
import { withCoach } from "@/lib/middleware/withAuth";
import prisma from "@/lib/prisma";
import { coachScope } from "@/lib/scoping";
import { planImportAiLimiter, planImportPreviewLimiter } from "@/lib/rate-limit";
import { createPlanSchema } from "@/lib/validations/schemas";
import {
  applyImportChoices,
  collectImportExercises,
  importExerciseLookup,
  defaultImportPick,
  IMPORT_CHOICE_PLACEHOLDER,
  importErrorBody,
  parseImportRows,
  settleAiRows,
  type ImportChoice,
  type PlanImportPreview,
  type RawImportRow,
} from "@/lib/plan-import";
import {
  findTemplateRows,
  loadWorkbook,
  TEMPLATE_HEADERS_MISSING_ERROR,
  workbookToText,
} from "@/lib/plan-import-xlsx";
import { aiImportConfigured, readPlanWithAi } from "@/lib/plan-import-ai";
import { normalizeWeightUnit } from "@logbook/shared/weight-units";

export const dynamic = "force-dynamic";

// Reading a large free-form plan with the AI reader can take a few minutes
export const maxDuration = 300;

/** Plan spreadsheets are tiny; anything bigger than this isn't one. */
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

/** Room for the multipart boundaries and the plan-name field. */
const MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + 64 * 1024;

const FILE_TOO_LARGE_ERROR = "File is too large. A plan spreadsheet stays well under 2 MB.";

/**
 * POST /api/plans/import/preview
 * Reads an uploaded spreadsheet (multipart: `file` plus the plan `name`) and
 * returns the plan it would create, without saving anything. A sheet laid
 * out like the template is read directly; any other layout goes to the AI
 * reader. The coach reviews the result, then POST /api/plans/import creates
 * it from the returned rows. Bad rows come back as
 * `rowErrors: [{ row, sheet?, message }]`, like the import itself.
 */
export const POST = withCoach(
  async (
    req: Request,
    _ctx: { params: Record<string, string> },
    session: Session,
    coachProfileId: string
  ) => {
    const { allowed } = await planImportPreviewLimiter(session.user.id);
    if (!allowed) {
      return NextResponse.json(
        { error: "Too many spreadsheets uploaded in the last hour. Try again later." },
        { status: 429 }
      );
    }

    // Refuse an oversized body before formData() buffers all of it. A body
    // without a Content-Length still hits the file-size check below (and
    // the platform's own request cap).
    const declaredLength = Number(req.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
      return NextResponse.json({ error: FILE_TOO_LARGE_ERROR }, { status: 413 });
    }

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return NextResponse.json({ error: "Expected a file upload" }, { status: 400 });
    }

    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Attach your spreadsheet" }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: FILE_TOO_LARGE_ERROR },
        { status: 413 }
      );
    }

    // Checked before any reading, so a taken name never costs an AI read
    const meta = createPlanSchema.pick({ name: true }).safeParse({ name: form.get("name") });
    if (!meta.success) {
      const issue = meta.error.issues[0];
      return NextResponse.json(
        { error: issue ? issue.message : "Invalid plan name" },
        { status: 400 }
      );
    }
    const existingPlan = await prisma.plan.findFirst({
      where: { ...coachScope(coachProfileId), sourceTemplateId: null, name: meta.data.name },
    });
    if (existingPlan) {
      return NextResponse.json({ error: "A plan with this name already exists" }, { status: 409 });
    }

    const loaded = await loadWorkbook(Buffer.from(await file.arrayBuffer()), file.name);
    if (!loaded.ok) {
      return NextResponse.json({ error: loaded.error }, { status: 400 });
    }

    // Unlabelled weight cells are in the coach's own unit (Settings)
    const coachUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { weightUnit: true },
    });
    const weightUnit = normalizeWeightUnit(coachUser?.weightUnit);

    let source: PlanImportPreview["source"] = "template";
    let rows: RawImportRow[] | null = findTemplateRows(loaded.workbook);
    let choices: ImportChoice[] = [];
    let notes: string[] = [];

    if (!rows) {
      if (!aiImportConfigured()) {
        return NextResponse.json({ error: TEMPLATE_HEADERS_MISSING_ERROR }, { status: 400 });
      }
      const text = workbookToText(loaded.workbook);
      if (!text.ok) {
        return NextResponse.json({ error: text.error }, { status: 400 });
      }
      const { allowed } = await planImportAiLimiter(session.user.id);
      if (!allowed) {
        return NextResponse.json(
          { error: "Too many spreadsheets read in the last hour. Try again later, or use the template." },
          { status: 429 }
        );
      }
      const read = await readPlanWithAi(text.text);
      if (!read.ok) {
        return NextResponse.json({ error: read.error }, { status: 422 });
      }
      // Values the reader couldn't fill in become choices for the coach
      // rather than errors; only what the review can't fix fails the upload
      const settled = settleAiRows(read.rows, read.suggestions, weightUnit);
      if (settled.errors.length > 0) {
        return NextResponse.json({ ...importErrorBody(settled.errors), source: "ai" }, { status: 400 });
      }
      source = "ai";
      rows = read.rows;
      choices = [...read.choices, ...settled.choices];
      notes = read.notes;
    }

    // Laid out with the reader's guesses, and stand-ins for values still to pick
    const { plan, errors } = parseImportRows(
      applyImportChoices(
        rows,
        choices,
        choices.map((c) => defaultImportPick(c) ?? IMPORT_CHOICE_PLACEHOLDER[c.field])
      ),
      weightUnit
    );
    if (!plan) {
      return NextResponse.json({ ...importErrorBody(errors), source }, { status: 400 });
    }

    const wanted = collectImportExercises(plan);
    // Matched the way the import itself will (see importExerciseLookup), so
    // "adds N new exercises" is what actually happens
    const existingExercises = await prisma.exercise.findMany({
      where: coachScope(coachProfileId),
      select: { id: true, name: true, deletedAt: true },
    });
    const library = importExerciseLookup(existingExercises);

    const preview: PlanImportPreview = {
      source,
      rows,
      plan,
      newExercises: wanted
        .map((w) => w.name)
        .filter((name) => {
          if (library.find(name)) return false;
          // Two spellings of one new exercise in the sheet are one addition
          library.add(name, name);
          return true;
        }),
      choices,
      notes,
      weightUnit,
    };
    return NextResponse.json(preview);
  }
);
