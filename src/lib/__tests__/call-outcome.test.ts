import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const m = vi.hoisted(() => ({ findUnique: vi.fn(), updateMany: vi.fn(), send: vi.fn() }));

vi.mock("@/lib/prisma", () => ({
  default: { waitlistEntry: { findUnique: m.findUnique, updateMany: m.updateMany } },
}));
vi.mock("@/lib/services/email", () => ({ sendSetupCallNoShow: m.send }));

import { markCallOutcome } from "@/lib/call-outcome";

const NOW = new Date("2026-12-02T17:00:00Z");
const past = new Date("2026-12-01T18:00:00Z");
const entry = (over: Record<string, unknown> = {}) => ({
  email: "sam@example.com",
  status: "INVITED",
  callStatus: "BOOKED",
  callStartsAt: past,
  callTimeZone: "America/Los_Angeles",
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_CAL_SETUP_CALL_LINK", "adrian-logbook.fit/setup-call");
  m.updateMany.mockResolvedValue({ count: 1 });
  m.send.mockResolvedValue(true);
});

afterEach(() => vi.unstubAllEnvs());

describe("markCallOutcome", () => {
  it("marks a past call completed, conditional on what was read", async () => {
    m.findUnique.mockResolvedValue(entry());
    expect(await markCallOutcome("e1", "COMPLETED", {}, NOW)).toEqual({ ok: true, emailed: null });
    expect(m.updateMany).toHaveBeenCalledWith({
      where: { id: "e1", callStatus: "BOOKED", callStartsAt: past },
      data: { callStatus: "COMPLETED" },
    });
    expect(m.send).not.toHaveBeenCalled();
  });

  it("emails a no-show a rebooking link when asked", async () => {
    m.findUnique.mockResolvedValue(entry());
    expect(await markCallOutcome("e1", "NO_SHOW", { emailNoShow: true }, NOW)).toEqual({
      ok: true,
      emailed: true,
    });
    expect(m.send).toHaveBeenCalledWith(
      "sam@example.com",
      "https://cal.com/adrian-logbook.fit/setup-call?email=sam%40example.com",
      { startsAt: past, timeZone: "America/Los_Angeles" },
      true
    );
  });

  it("marks a no-show without emailing when not asked", async () => {
    m.findUnique.mockResolvedValue(entry());
    await markCallOutcome("e1", "NO_SHOW", {}, NOW);
    expect(m.send).not.toHaveBeenCalled();
  });

  it("never emails on a correction to no-show", async () => {
    m.findUnique.mockResolvedValue(entry({ callStatus: "COMPLETED" }));
    expect(await markCallOutcome("e1", "NO_SHOW", { emailNoShow: true }, NOW)).toEqual({
      ok: true,
      emailed: null,
    });
    expect(m.send).not.toHaveBeenCalled();
  });

  it("refuses a call that hasn't started, a cancelled one, and a lost race", async () => {
    m.findUnique.mockResolvedValue(entry({ callStartsAt: new Date("2026-12-03T18:00:00Z") }));
    expect(await markCallOutcome("e1", "COMPLETED", {}, NOW)).toEqual({ ok: false, reason: "not_started" });

    m.findUnique.mockResolvedValue(entry({ callStatus: "CANCELLED" }));
    expect(await markCallOutcome("e1", "COMPLETED", {}, NOW)).toEqual({ ok: false, reason: "no_call" });

    m.findUnique.mockResolvedValue(null);
    expect(await markCallOutcome("e1", "COMPLETED", {}, NOW)).toEqual({ ok: false, reason: "not_found" });

    m.findUnique.mockResolvedValue(entry());
    m.updateMany.mockResolvedValue({ count: 0 });
    expect(await markCallOutcome("e1", "NO_SHOW", { emailNoShow: true }, NOW)).toEqual({
      ok: false,
      reason: "changed",
    });
    expect(m.send).not.toHaveBeenCalled();
  });
});
