import { describe, it, expect, beforeEach, vi } from "vitest";

const m = vi.hoisted(() => ({ findUnique: vi.fn(), sendWelcome: vi.fn(), limiter: vi.fn() }));

vi.mock("@/lib/prisma", () => ({ default: { waitlistEntry: { findUnique: m.findUnique } } }));
vi.mock("@/lib/waitlist-welcome", () => ({ WELCOME_SELECT: {}, sendWelcome: m.sendWelcome }));
vi.mock("@/lib/rate-limit", () => ({ waitlistLimiter: m.limiter, getClientIp: () => "1.2.3.4" }));

import { POST } from "../waitlist/welcome/route";

const call = (email: string) =>
  POST(
    new Request("http://x/api/waitlist/welcome", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    })
  );

beforeEach(() => {
  vi.clearAllMocks();
  m.limiter.mockResolvedValue({ allowed: true });
  m.sendWelcome.mockResolvedValue("sent");
});

describe("POST /api/waitlist/welcome", () => {
  it("sends the welcome for an entry on the list", async () => {
    m.findUnique.mockResolvedValue({ id: "e1" });
    expect((await call("Sam@Example.com")).status).toBe(204);
    expect(m.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: "sam@example.com" } })
    );
    expect(m.sendWelcome).toHaveBeenCalledWith({ id: "e1" });
  });

  it("answers the same for an address that isn't on the list", async () => {
    m.findUnique.mockResolvedValue(null);
    expect((await call("nobody@example.com")).status).toBe(204);
    expect(m.sendWelcome).not.toHaveBeenCalled();
  });

  it("is rate limited", async () => {
    m.limiter.mockResolvedValue({ allowed: false });
    expect((await call("sam@example.com")).status).toBe(429);
    expect(m.findUnique).not.toHaveBeenCalled();
  });
});
