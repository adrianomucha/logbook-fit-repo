import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const m = vi.hoisted(() => ({ updateMany: vi.fn(), limiter: vi.fn(), send: vi.fn() }));

vi.mock("@/lib/prisma", () => ({ default: { waitlistEntry: { updateMany: m.updateMany } } }));
vi.mock("@/lib/rate-limit", () => ({ waitlistResendLimiter: m.limiter }));
vi.mock("@/lib/services/email", () => ({ sendWaitlistWelcome: m.send }));

import { sendWelcome } from "@/lib/waitlist-welcome";

const NOW = new Date("2026-12-02T10:00:00Z");
const entry = (over: Record<string, unknown> = {}) => ({
  id: "e1",
  email: "sam@example.com",
  status: "PENDING" as const,
  clientCount: "6-15",
  callStatus: null,
  welcomeSentAt: null,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_CAL_SETUP_CALL_LINK", "adrian-logbook.fit/setup-call");
  m.updateMany.mockResolvedValue({ count: 1 });
  m.limiter.mockResolvedValue({ allowed: true });
  m.send.mockResolvedValue(true);
});

afterEach(() => vi.unstubAllEnvs());

describe("sendWelcome", () => {
  it("claims the first welcome and offers a coach the booking link", async () => {
    expect(await sendWelcome(entry(), NOW)).toBe("sent");
    expect(m.updateMany).toHaveBeenCalledWith({
      where: { id: "e1", welcomeSentAt: null },
      data: { welcomeSentAt: NOW },
    });
    expect(m.send).toHaveBeenCalledWith(
      "sam@example.com",
      "https://cal.com/adrian-logbook.fit/setup-call?email=sam%40example.com"
    );
  });

  it("sends the plain version to someone not coaching yet", async () => {
    await sendWelcome(entry({ clientCount: "not-coaching" }), NOW);
    expect(m.send).toHaveBeenCalledWith("sam@example.com", null);
  });

  it("sends nothing to a coach who booked or was already invited", async () => {
    expect(await sendWelcome(entry({ callStatus: "BOOKED" }), NOW)).toBe("skipped");
    expect(await sendWelcome(entry({ status: "INVITED" }), NOW)).toBe("skipped");
    expect(m.send).not.toHaveBeenCalled();
  });

  it("sends once when the card and the daily job race for it", async () => {
    m.updateMany.mockResolvedValue({ count: 0 });
    expect(await sendWelcome(entry(), NOW)).toBe("skipped");
    expect(m.send).not.toHaveBeenCalled();
  });

  it("releases the claim when the email doesn't send, so the daily job retries", async () => {
    m.send.mockResolvedValue(false);
    expect(await sendWelcome(entry(), NOW)).toBe("failed");
    expect(m.updateMany).toHaveBeenLastCalledWith({
      where: { id: "e1", welcomeSentAt: NOW },
      data: { welcomeSentAt: null },
    });
  });

  it("re-sends to a repeat signup at most once a day", async () => {
    const welcomed = entry({ welcomeSentAt: new Date("2026-11-20T10:00:00Z") });
    expect(await sendWelcome(welcomed, NOW)).toBe("sent");

    m.limiter.mockResolvedValue({ allowed: false });
    expect(await sendWelcome(welcomed, NOW)).toBe("skipped");
    expect(m.send).toHaveBeenCalledTimes(1);
    expect(m.updateMany).not.toHaveBeenCalled();
  });
});
