import prisma from "@/lib/prisma";
import { SAMPLE_PLAN_NAME } from "@/lib/sample-client";

/**
 * The whole path from a waitlist signup to a working coach, per channel
 * (the signup's `source`: utm_source, else the referring host, else
 * "direct"), so the next launch push goes where coaches actually come from,
 * not just where signups do.
 *
 * Each step counts the signups that got at least that far, so every step is
 * a share of the channel's signups:
 *
 *  - booked:    ever booked a setup call (cancelled ones included)
 *  - completed: the call happened (marked completed by the admin)
 *  - account:   has a coach account under that email
 *  - plan:      has a plan of their own (the sample plan doesn't count)
 *  - client:    has an active client (the sample client doesn't count)
 *
 * Coaches who sign up without a waitlist entry (open signup) have no channel
 * yet, so they aren't counted here.
 */
export const FUNNEL_STEPS = ["signups", "booked", "completed", "account", "plan", "client"] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];

export type FunnelCounts = Record<FunnelStep, number>;

export interface ChannelFunnelRow {
  channel: string;
  counts: FunnelCounts;
}

export interface FunnelEntry {
  email: string;
  source: string | null;
  callBookedAt: Date | null;
  callStatus: string | null;
}

export interface FunnelAccount {
  plans: number;
  clients: number;
}

const emptyCounts = (): FunnelCounts => ({
  signups: 0,
  booked: 0,
  completed: 0,
  account: 0,
  plan: 0,
  client: 0,
});

/**
 * Rolls entries up into one row per channel, biggest first, plus the total
 * across all channels. Pure, so it's tested without a database.
 */
export function aggregateFunnel(
  entries: FunnelEntry[],
  accounts: Map<string, FunnelAccount>
): { rows: ChannelFunnelRow[]; total: FunnelCounts } {
  const byChannel = new Map<string, FunnelCounts>();
  const total = emptyCounts();

  for (const entry of entries) {
    // Signups from before attribution existed have no source: they group as
    // "unknown" rather than dropping out of the totals
    const channel = entry.source || "unknown";
    const counts = byChannel.get(channel) ?? emptyCounts();
    byChannel.set(channel, counts);

    const account = accounts.get(entry.email);
    const reached: Record<FunnelStep, boolean> = {
      signups: true,
      booked: entry.callBookedAt !== null,
      completed: entry.callStatus === "COMPLETED",
      account: account !== undefined,
      plan: (account?.plans ?? 0) > 0,
      client: (account?.clients ?? 0) > 0,
    };
    for (const step of FUNNEL_STEPS) {
      if (reached[step]) {
        counts[step] += 1;
        total[step] += 1;
      }
    }
  }

  const rows = [...byChannel.entries()]
    .map(([channel, counts]) => ({ channel, counts }))
    .sort((a, b) => b.counts.signups - a.counts.signups || a.channel.localeCompare(b.channel));
  return { rows, total };
}

/** The funnel for every waitlist signup so far. */
export async function channelFunnel(): Promise<{ rows: ChannelFunnelRow[]; total: FunnelCounts }> {
  const entries = await prisma.waitlistEntry.findMany({
    select: { email: true, source: true, callBookedAt: true, callStatus: true },
  });
  if (entries.length === 0) return { rows: [], total: emptyCounts() };

  const users = await prisma.user.findMany({
    where: {
      email: { in: entries.map((e) => e.email) },
      role: "COACH",
      deletedAt: null,
    },
    select: {
      email: true,
      coachProfile: {
        select: {
          _count: {
            select: {
              plans: {
                where: { sourceTemplateId: null, deletedAt: null, name: { not: SAMPLE_PLAN_NAME } },
              },
              clients: { where: { status: "ACTIVE", client: { isSample: false } } },
            },
          },
        },
      },
    },
  });

  const accounts = new Map<string, FunnelAccount>(
    users.map((u) => [
      u.email,
      {
        plans: u.coachProfile?._count.plans ?? 0,
        clients: u.coachProfile?._count.clients ?? 0,
      },
    ])
  );
  return aggregateFunnel(entries, accounts);
}
