import { describe, it, expect, beforeEach, vi } from "vitest";

const m = vi.hoisted(() => ({ entries: vi.fn(), users: vi.fn() }));

vi.mock("@/lib/prisma", () => ({
  default: { waitlistEntry: { findMany: m.entries }, user: { findMany: m.users } },
}));

import { aggregateFunnel, channelFunnel, type FunnelEntry } from "@/lib/channel-funnel";

const booked = new Date("2026-11-20T10:00:00Z");
const e = (email: string, source: string | null, over: Partial<FunnelEntry> = {}): FunnelEntry => ({
  email,
  source,
  callBookedAt: null,
  callStatus: null,
  ...over,
});

beforeEach(() => vi.clearAllMocks());

describe("aggregateFunnel", () => {
  it("counts how far each signup got, per channel, biggest channel first", () => {
    const entries = [
      e("a@x.com", "instagram", { callBookedAt: booked, callStatus: "COMPLETED" }),
      e("b@x.com", "instagram", { callBookedAt: booked, callStatus: "NO_SHOW" }),
      e("c@x.com", "instagram", { callBookedAt: booked, callStatus: "CANCELLED" }),
      e("d@x.com", "reddit"),
      e("old@x.com", null),
    ];
    const accounts = new Map([
      ["a@x.com", { plans: 2, clients: 1 }],
      ["b@x.com", { plans: 0, clients: 0 }],
      ["d@x.com", { plans: 1, clients: 0 }],
    ]);

    const { rows, total } = aggregateFunnel(entries, accounts);

    expect(rows.map((r) => r.channel)).toEqual(["instagram", "reddit", "unknown"]);
    expect(rows[0].counts).toEqual({
      signups: 3,
      booked: 3, // cancelled bookings still count as booked
      completed: 1,
      account: 2,
      plan: 1,
      client: 1,
    });
    expect(rows[1].counts).toEqual({ signups: 1, booked: 0, completed: 0, account: 1, plan: 1, client: 0 });
    expect(total).toEqual({ signups: 5, booked: 3, completed: 1, account: 3, plan: 2, client: 1 });
  });

  it("is empty with no signups", () => {
    expect(aggregateFunnel([], new Map())).toEqual({
      rows: [],
      total: { signups: 0, booked: 0, completed: 0, account: 0, plan: 0, client: 0 },
    });
  });
});

describe("channelFunnel", () => {
  it("counts plans and clients without the sample client or its plan", async () => {
    m.entries.mockResolvedValue([e("a@x.com", "instagram")]);
    m.users.mockResolvedValue([
      { email: "a@x.com", coachProfile: { _count: { plans: 1, clients: 2 } } },
    ]);

    const { rows } = await channelFunnel();

    expect(rows[0].counts).toMatchObject({ account: 1, plan: 1, client: 1 });
    const { where, select } = m.users.mock.calls[0][0];
    expect(where).toMatchObject({ role: "COACH", deletedAt: null, email: { in: ["a@x.com"] } });
    const counted = select.coachProfile.select._count.select;
    expect(counted.plans.where).toMatchObject({
      sourceTemplateId: null,
      deletedAt: null,
      name: { not: "Sample: Foundation Strength" },
    });
    expect(counted.clients.where).toEqual({ status: "ACTIVE", client: { isSample: false } });
  });

  it("skips the account lookup when there are no signups", async () => {
    m.entries.mockResolvedValue([]);
    expect((await channelFunnel()).rows).toEqual([]);
    expect(m.users).not.toHaveBeenCalled();
  });
});
