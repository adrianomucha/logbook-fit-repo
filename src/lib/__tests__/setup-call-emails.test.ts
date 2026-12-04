import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const m = vi.hoisted(() => ({
  findMany: vi.fn(),
  updateMany: vi.fn(),
  sendPrep: vi.fn(),
  sendWelcome: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  default: { waitlistEntry: { findMany: m.findMany, updateMany: m.updateMany } },
}));
vi.mock("@/lib/services/email", () => ({ sendSetupCallPrep: m.sendPrep }));
vi.mock("@/lib/waitlist-welcome", () => ({ WELCOME_SELECT: {}, sendWelcome: m.sendWelcome }));

import { sendMissedWelcomes, sendSetupCallPrepReminders } from "@/lib/setup-call-emails";

const NOW = new Date("2026-12-02T17:00:00Z");
const HOUR = 60 * 60 * 1000;
const noPause = async () => {};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXTAUTH_URL", "https://logbook.fit");
  m.updateMany.mockResolvedValue({ count: 1 });
  m.sendPrep.mockResolvedValue(true);
});

afterEach(() => vi.unstubAllEnvs());

describe("sendMissedWelcomes", () => {
  it("covers waiting signups with no booked call and no welcome, at least an hour old", async () => {
    m.findMany.mockResolvedValue([{ id: "e1" }, { id: "e2" }]);
    m.sendWelcome.mockResolvedValueOnce("sent").mockResolvedValueOnce("failed");

    expect(await sendMissedWelcomes(NOW, noPause)).toEqual({ sent: 1, failures: 1 });

    const { where } = m.findMany.mock.calls[0][0];
    expect(where).toMatchObject({ status: "PENDING", welcomeSentAt: null });
    expect(where.OR).toEqual([{ callStatus: null }, { callStatus: "CANCELLED" }]);
    expect(where.createdAt).toEqual({ lte: new Date(NOW.getTime() - HOUR) });
  });
});

describe("sendSetupCallPrepReminders", () => {
  const booked = {
    id: "e1",
    email: "sam@example.com",
    inviteToken: "tok_abc",
    callStartsAt: new Date("2026-12-03T15:00:00Z"),
    callTimeZone: "America/New_York",
  };

  it("reminds invited coaches whose call is 12 to 36 hours away, with their existing invite link", async () => {
    m.findMany.mockResolvedValue([booked]);

    expect(await sendSetupCallPrepReminders(NOW, noPause)).toEqual({ sent: 1, failures: 0 });

    const { where } = m.findMany.mock.calls[0][0];
    expect(where).toMatchObject({ status: "INVITED", callStatus: "BOOKED", callPrepSentAt: null });
    expect(where.callStartsAt).toEqual({
      gte: new Date(NOW.getTime() + 12 * HOUR),
      lte: new Date(NOW.getTime() + 36 * HOUR),
    });
    expect(m.sendPrep).toHaveBeenCalledWith(
      "sam@example.com",
      "https://logbook.fit/signup?beta=tok_abc",
      { startsAt: booked.callStartsAt, timeZone: "America/New_York" }
    );
    // Claimed, never rotating the token
    expect(m.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ id: "e1", status: "INVITED" }),
      data: { callPrepSentAt: NOW },
    });
  });

  it("skips a coach who signed up since the read", async () => {
    m.findMany.mockResolvedValue([booked]);
    m.updateMany.mockResolvedValue({ count: 0 });
    expect(await sendSetupCallPrepReminders(NOW, noPause)).toEqual({ sent: 0, failures: 0 });
    expect(m.sendPrep).not.toHaveBeenCalled();
  });

  it("releases the claim when the email doesn't send", async () => {
    m.findMany.mockResolvedValue([booked]);
    m.sendPrep.mockResolvedValue(false);
    expect(await sendSetupCallPrepReminders(NOW, noPause)).toEqual({ sent: 0, failures: 1 });
    expect(m.updateMany).toHaveBeenLastCalledWith({
      where: { id: "e1", callPrepSentAt: NOW },
      data: { callPrepSentAt: null },
    });
  });
});
