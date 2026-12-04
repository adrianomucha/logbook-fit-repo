import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const m = vi.hoisted(() => ({ getSession: vi.fn(), mark: vi.fn() }));

vi.mock("@/lib/session", () => ({ getSession: m.getSession }));
vi.mock("@/lib/call-outcome", () => ({ markCallOutcome: m.mark }));

import { PATCH } from "../admin/waitlist/[id]/call/route";

const patch = (body: unknown) =>
  PATCH(
    new Request("http://x/api/admin/waitlist/e1/call", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: "e1" }) }
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ADMIN_EMAILS", "owner@logbook.fit");
  m.getSession.mockResolvedValue({ user: { email: "owner@logbook.fit" } });
});

afterEach(() => vi.unstubAllEnvs());

describe("PATCH /api/admin/waitlist/[id]/call", () => {
  it("refuses anyone who isn't an admin", async () => {
    m.getSession.mockResolvedValue({ user: { email: "coach@example.com" } });
    expect((await patch({ outcome: "COMPLETED" })).status).toBe(401);
    expect(m.mark).not.toHaveBeenCalled();
  });

  it("passes the outcome and the email choice through", async () => {
    m.mark.mockResolvedValue({ ok: true, emailed: true });
    const res = await patch({ outcome: "NO_SHOW", email: true });
    expect(await res.json()).toEqual({ ok: true, emailed: true });
    expect(m.mark).toHaveBeenCalledWith("e1", "NO_SHOW", { emailNoShow: true });
  });

  it("rejects an unknown outcome", async () => {
    expect((await patch({ outcome: "MAYBE" })).status).toBe(400);
    expect(m.mark).not.toHaveBeenCalled();
  });

  it("explains a call that hasn't started", async () => {
    m.mark.mockResolvedValue({ ok: false, reason: "not_started" });
    const res = await patch({ outcome: "COMPLETED" });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "This call hasn't started yet" });
  });
});
