import { describe, it, expect, beforeEach, vi } from "vitest";

const m = vi.hoisted(() => ({ entries: vi.fn(), users: vi.fn() }));

vi.mock("@/lib/prisma", () => ({
  default: { waitlistEntry: { findMany: m.entries }, user: { findMany: m.users } },
}));

import { callDayLabel, prepStage, upcomingCallPrep } from "@/lib/call-prep";

const NOW = new Date("2026-12-02T17:00:00Z");
const HOUR = 60 * 60 * 1000;

const entry = (email: string, startsAt: string) => ({
  id: `e-${email}`,
  email,
  callStartsAt: new Date(startsAt),
  clientCount: "6-15",
  currentTool: "spreadsheets",
  source: "instagram",
});

beforeEach(() => vi.clearAllMocks());

describe("upcomingCallPrep", () => {
  it("looks at booked calls from 14 days ago to 14 days ahead", async () => {
    m.entries.mockResolvedValue([]);
    expect(await upcomingCallPrep(NOW)).toEqual([]);
    const { where } = m.entries.mock.calls[0][0];
    expect(where.callStatus).toBe("BOOKED");
    expect(where.callStartsAt).toEqual({
      gte: new Date(NOW.getTime() - 14 * 24 * HOUR),
      lte: new Date(NOW.getTime() + 14 * 24 * HOUR),
    });
    expect(m.users).not.toHaveBeenCalled();
  });

  it("joins each call to the coach's account, leaving the sample client out of the counts", async () => {
    m.entries.mockResolvedValue([
      entry("new@example.com", "2026-12-01T15:00:00Z"),
      entry("busy@example.com", "2026-12-04T15:00:00Z"),
    ]);
    m.users.mockResolvedValue([
      {
        email: "busy@example.com",
        name: "Sam Rivera",
        createdAt: new Date("2026-11-28T10:00:00Z"),
        avatarUrl: "https://x/a.png",
        coachProfile: {
          bio: "  ",
          plans: [{ name: "Hypertrophy" }, { name: "Strength" }, { name: "Cut" }, { name: "Peak" }],
          clients: [{ client: { isSample: true } }, { client: { isSample: false } }],
          invites: [{ id: "i1" }],
        },
      },
    ]);

    const [fresh, busy] = await upcomingCallPrep(NOW);

    expect(fresh).toMatchObject({
      email: "new@example.com",
      account: null,
      stage: "no-account",
      // Yesterday's call, still booked: waiting for an outcome
      needsOutcome: true,
    });
    expect(busy.stage).toBe("has-plan");
    expect(busy.needsOutcome).toBe(false);
    expect(busy.account).toEqual({
      name: "Sam Rivera",
      signedUpAt: new Date("2026-11-28T10:00:00Z"),
      hasPhoto: true,
      hasBio: false,
      planCount: 4,
      planNames: ["Hypertrophy", "Strength", "Cut"],
      activeClients: 1,
      pendingInvites: 1,
      triedSampleClient: true,
    });

    const { where } = m.users.mock.calls[0][0];
    expect(where).toMatchObject({ role: "COACH", deletedAt: null });
    expect(where.email.in).toEqual(["new@example.com", "busy@example.com"]);
  });
});

describe("prepStage", () => {
  it("reads the stage from the account", () => {
    expect(prepStage(null)).toBe("no-account");
    const account = {
      name: "Sam",
      signedUpAt: NOW,
      hasPhoto: false,
      hasBio: false,
      planCount: 0,
      planNames: [],
      activeClients: 0,
      pendingInvites: 0,
      triedSampleClient: false,
    };
    expect(prepStage(account)).toBe("no-plan");
    expect(prepStage({ ...account, planCount: 1 })).toBe("has-plan");
  });
});

describe("callDayLabel", () => {
  it("counts calendar days in the admin's time zone", () => {
    // 17:00 UTC is 09:00 in Los Angeles
    expect(callDayLabel(new Date("2026-12-03T05:00:00Z"), NOW, "America/Los_Angeles")).toBe("Today");
    expect(callDayLabel(new Date("2026-12-03T09:00:00Z"), NOW, "America/Los_Angeles")).toBe("Tomorrow");
    expect(callDayLabel(new Date("2026-12-06T18:00:00Z"), NOW, "America/Los_Angeles")).toBe("In 4 days");
    // The same moment is already tomorrow in Warsaw
    expect(callDayLabel(new Date("2026-12-03T05:00:00Z"), NOW, "Europe/Warsaw")).toBe("Tomorrow");
    expect(callDayLabel(new Date("2026-12-01T18:00:00Z"), NOW, "America/Los_Angeles")).toBe("Yesterday");
    expect(callDayLabel(new Date("2026-11-29T18:00:00Z"), NOW, "America/Los_Angeles")).toBe("3 days ago");
  });
});
