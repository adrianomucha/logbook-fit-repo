import { describe, it, expect, beforeEach, vi } from "vitest";

const { getSession, findFirst, updateMany, findUniqueOrThrow, notifyCheckInResponse } = vi.hoisted(() => ({
  getSession: vi.fn(),
  findFirst: vi.fn(),
  updateMany: vi.fn(),
  findUniqueOrThrow: vi.fn(),
  notifyCheckInResponse: vi.fn(),
}));

vi.mock("@/lib/session", () => ({ getSession }));
vi.mock("@/lib/scoping", async (orig) => ({
  ...(await orig<typeof import("@/lib/scoping")>()),
  getClientProfileId: async () => "client-a",
}));
vi.mock("@/lib/push", () => ({ notifyCheckInResponse }));
vi.mock("@/lib/prisma", () => ({
  default: { checkIn: { findFirst, updateMany, findUniqueOrThrow } },
}));

import { PUT as respond } from "../check-ins/[id]/client-respond/route";

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const put = () =>
  new Request("http://x", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ effortRating: "MEDIUM", painBlockers: "none" }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  getSession.mockResolvedValue({ user: { id: "u1", role: "CLIENT", email: "c@example.com" } });
  findFirst.mockResolvedValue({ id: "ci-1", status: "PENDING" });
  updateMany.mockResolvedValue({ count: 1 });
  findUniqueOrThrow.mockResolvedValue({
    id: "ci-1",
    coach: { userId: "coach-user" },
    client: { user: { name: "Jean" } },
  });
});

describe("PUT /api/check-ins/[id]/client-respond", () => {
  it("saves the answer only while the check-in is still pending, and tells the coach", async () => {
    const res = await respond(put(), params("ci-1"));
    expect(res.status).toBe(200);
    expect(updateMany.mock.calls[0][0].where).toEqual({ id: "ci-1", clientId: "client-a", status: "PENDING" });
    expect(notifyCheckInResponse).toHaveBeenCalledTimes(1);
  });

  it("answers 404 without a second push when another request got there first", async () => {
    updateMany.mockResolvedValue({ count: 0 });
    const res = await respond(put(), params("ci-1"));
    expect(res.status).toBe(404);
    expect(notifyCheckInResponse).not.toHaveBeenCalled();
  });
});
