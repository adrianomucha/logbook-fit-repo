import type { ChannelFunnelRow, FunnelCounts, FunnelStep } from '@/lib/channel-funnel';
import { FUNNEL_STEPS } from '@/lib/channel-funnel';

const LABELS: Record<FunnelStep, string> = {
  signups: 'Signups',
  booked: 'Booked a call',
  completed: 'Call completed',
  account: 'Signed up',
  plan: 'Has a plan',
  client: 'First client',
};

function Cell({ counts, step }: { counts: FunnelCounts; step: FunnelStep }) {
  const n = counts[step];
  if (step === 'signups') {
    return <span className="font-mono font-semibold tabular-nums">{n}</span>;
  }
  const pct = counts.signups > 0 ? Math.round((n / counts.signups) * 100) : 0;
  return (
    <span className="whitespace-nowrap font-mono tabular-nums">
      <span className="font-semibold">{n}</span>
      <span className="ml-1.5 text-muted-foreground">{pct}%</span>
    </span>
  );
}

/**
 * The admin's per-channel funnel, from waitlist signup to first client
 * (see lib/channel-funnel.ts for what each step counts). Percentages are of
 * the channel's signups, so channels of different sizes compare directly.
 */
export function ChannelFunnel({ rows, total }: { rows: ChannelFunnelRow[]; total: FunnelCounts }) {
  if (rows.length === 0) return null;

  return (
    <div className="mt-8">
      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
        By channel
        <span className="normal-case tracking-normal"> · signup to first client, % of each channel’s signups</span>
      </p>
      <div className="mt-3 overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="shadow-[inset_0_-1px_0_0_hsl(var(--border))]">
            <tr className="text-left font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
              <th className="px-4 py-3 font-medium">Channel</th>
              {FUNNEL_STEPS.map((step) => (
                <th key={step} className="whitespace-nowrap px-4 py-3 text-right font-medium">
                  {LABELS[step]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.channel} className="border-b border-border/60">
                <td className="px-4 py-2.5 font-medium">{row.channel}</td>
                {FUNNEL_STEPS.map((step) => (
                  <td key={step} className="px-4 py-2.5 text-right">
                    <Cell counts={row.counts} step={step} />
                  </td>
                ))}
              </tr>
            ))}
            {rows.length > 1 && (
              <tr className="bg-muted/40">
                <td className="px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                  All channels
                </td>
                {FUNNEL_STEPS.map((step) => (
                  <td key={step} className="px-4 py-2.5 text-right">
                    <Cell counts={total} step={step} />
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
