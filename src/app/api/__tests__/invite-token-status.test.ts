import { describe, it, expect, beforeEach, vi } from "vitest";

const { getSession, inviteFindUnique } = vi.hoisted(() => ({
  getSession: vi.fn(),
  inviteFindUnique: vi.fn(),
}));

vi.mock("@/lib/session", () => ({ getSession }));
vi.mock("@/lib/prisma", () => ({
  default: { clientInvite: { findUnique: inviteFindUnique } },
}));

import { GET as readInvite } from "../invites/[token]/route";

const params = (token: string) => ({ params: Promise.resolve({ token }) });
const tomorrow = () => new Date(Date.now() + 24 * 60 * 60 * 1000);
const invite = (overrides: Record<string, unknown> = {}) => ({
  status: "PENDING",
  expiresAt: tomorrow(),
  email: null,
  note: null,
  coachId: "coach-a",
  coach: { bio: null, user: { name: "Sam Coach", avatarUrl: null } },
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  getSession.mockResolvedValue(null);
});

describe("GET /api/invites/[token]", () => {
  it("shows a pending, unexpired invite as valid", async () => {
    inviteFindUnique.mockResolvedValue(invite());
    const res = await readInvite(new Request("http://x"), params("t"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ valid: true, coachName: "Sam Coach" });
  });

  it("reports a revoked invite as expired even before its expiry date", async () => {
    inviteFindUnique.mockResolvedValue(invite({ status: "EXPIRED" }));
    const res = await readInvite(new Request("http://x"), params("t"));
    expect(res.status).toBe(410);
    expect(await res.json()).toEqual({ valid: false, reason: "expired" });
  });

  it("reports an accepted invite as used", async () => {
    inviteFindUnique.mockResolvedValue(invite({ status: "ACCEPTED" }));
    const res = await readInvite(new Request("http://x"), params("t"));
    expect(res.status).toBe(410);
    expect(await res.json()).toEqual({ valid: false, reason: "used" });
  });
});
