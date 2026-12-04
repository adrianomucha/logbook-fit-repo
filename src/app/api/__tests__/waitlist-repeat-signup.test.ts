import { describe, it, expect, beforeEach, vi } from "vitest";

const { userFindFirst, createMany, waitlistLimiter, sendWaitlistWelcome } = vi.hoisted(() => ({
  userFindFirst: vi.fn(),
  createMany: vi.fn(),
  waitlistLimiter: vi.fn(),
  sendWaitlistWelcome: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  default: {
    user: { findFirst: userFindFirst },
    waitlistEntry: { createMany },
  },
}));
vi.mock("@/lib/services/email", () => ({ sendWaitlistWelcome }));
vi.mock("@/lib/rate-limit", () => ({
  waitlistLimiter,
  getClientIp: () => "1.2.3.4",
}));

import { POST as joinWaitlist } from "../waitlist/route";

const signup = (email = "coach@example.com") =>
  joinWaitlist(
    new Request("http://x", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    })
  );

beforeEach(() => {
  vi.clearAllMocks();
  waitlistLimiter.mockResolvedValue({ allowed: true });
  userFindFirst.mockResolvedValue(null);
});

describe("POST /api/waitlist", () => {
  it("saves a first signup without emailing yet (the welcome waits for the card)", async () => {
    createMany.mockResolvedValue({ count: 1 });
    const res = await signup();
    expect(res.status).toBe(201);
    expect(createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ email: "coach@example.com" })],
      skipDuplicates: true,
    });
    expect(sendWaitlistWelcome).not.toHaveBeenCalled();
  });

  it("answers a repeat signup exactly like a first one", async () => {
    createMany.mockResolvedValue({ count: 0 });
    const res = await signup();
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });
    expect(sendWaitlistWelcome).not.toHaveBeenCalled();
  });

  it("sends someone with an account to sign in", async () => {
    userFindFirst.mockResolvedValue({ id: "u1" });
    const res = await signup();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "already_registered" });
    expect(createMany).not.toHaveBeenCalled();
  });
});
