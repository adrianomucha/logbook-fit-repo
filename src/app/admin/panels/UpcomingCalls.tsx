import type { CallPrep, PrepStage } from '@/lib/call-prep';
import { callDayLabel } from '@/lib/call-prep';
import { CLIENT_COUNTS, CURRENT_TOOLS, answerLabel } from '@/lib/waitlist-answers';
import { CallOutcomeActions } from './CallOutcomeActions';

const STAGE: Record<PrepStage, { label: string; className: string }> = {
  'no-account': {
    label: 'Not signed up',
    className: 'border border-border text-muted-foreground',
  },
  'no-plan': {
    label: 'Signed up, no plan',
    className: 'bg-muted text-foreground',
  },
  'has-plan': {
    label: 'Has a plan',
    className: 'bg-brand text-brand-foreground',
  },
};

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** What they told us on the waitlist, as one line */
function waitlistLine(call: CallPrep): string {
  const clients = answerLabel(CLIENT_COUNTS, call.clientCount);
  const tool = answerLabel(CURRENT_TOOLS, call.currentTool);
  return [
    clients && (call.clientCount === 'not-coaching' ? clients : `${clients} clients`),
    tool && `Uses ${tool}`,
    call.source && `via ${call.source}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** What they've done in the app so far, as one line */
function accountLine(call: CallPrep, dateFmt: Intl.DateTimeFormat): string {
  const a = call.account;
  if (!a) return 'Hasn’t used their invite yet.';
  const plans =
    a.planCount === 0
      ? 'No plans'
      : `${plural(a.planCount, 'plan')}: ${a.planNames.join(', ')}${a.planCount > a.planNames.length ? ', …' : ''}`;
  const profile =
    a.hasPhoto && a.hasBio
      ? 'photo and bio'
      : a.hasPhoto
        ? 'photo, no bio'
        : a.hasBio
          ? 'bio, no photo'
          : 'no photo or bio';
  return [
    `Signed up ${dateFmt.format(a.signedUpAt)}`,
    plans,
    plural(a.activeClients, 'client'),
    a.pendingInvites > 0 && plural(a.pendingInvites, 'invite') + ' pending',
    a.triedSampleClient && 'tried the sample client',
    profile,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** "8 completed · 1 no-show (11%)", or null before any call is marked */
function outcomeSummary({ completed, noShow }: { completed: number; noShow: number }): string | null {
  const total = completed + noShow;
  if (total === 0) return null;
  const rate = Math.round((noShow / total) * 100);
  return `${completed} completed · ${plural(noShow, 'no-show')} (${rate}%)`;
}

/**
 * The admin's one-glance view of setup calls: before each call, when it is,
 * what the coach told us on the waitlist, and how far they've got in the
 * app, with a badge for the stage that decides what the call is for; after
 * it, buttons to mark it completed or a no-show (past calls waiting for that
 * come first). Server-rendered from upcomingCallPrep (lib/call-prep.ts).
 */
export function UpcomingCalls({
  calls,
  outcomes,
  timeZone,
  now = new Date(),
}: {
  calls: CallPrep[];
  outcomes: { completed: number; noShow: number };
  timeZone: string;
  now?: Date;
}) {
  const summary = outcomeSummary(outcomes);
  if (calls.length === 0 && !summary) return null;

  return (
    <div className="mt-8">
      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
        Setup calls
        {summary && <span className="normal-case tracking-normal"> · {summary}</span>}
      </p>
      {calls.length > 0 && <CallList calls={calls} timeZone={timeZone} now={now} />}
    </div>
  );
}

function CallList({ calls, timeZone, now }: { calls: CallPrep[]; timeZone: string; now: Date }) {
  const timeFmt = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  });
  const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone });

  return (
    <ul className="mt-3 divide-y divide-border/60 rounded-xl border border-border">
      {calls.map((call) => {
        const stage = STAGE[call.stage];
        const waitlist = waitlistLine(call);
        return (
          <li
            key={call.entryId}
            className="grid gap-x-6 gap-y-2 px-4 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)_auto] sm:items-start"
          >
            <div>
              <p className="font-mono text-sm font-semibold tabular-nums">
                {timeFmt.format(call.startsAt)}
              </p>
              <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                {callDayLabel(call.startsAt, now, timeZone)}
              </p>
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {call.account ? (
                  <>
                    {call.account.name}{' '}
                    <span className="font-normal text-muted-foreground">{call.email}</span>
                  </>
                ) : (
                  call.email
                )}
              </p>
              {waitlist && <p className="mt-0.5 text-sm text-muted-foreground">{waitlist}</p>}
              <p className="mt-0.5 text-sm text-muted-foreground">{accountLine(call, dateFmt)}</p>
            </div>
            <div className="flex flex-col items-start gap-2 sm:items-end">
              <span
                className={`inline-flex w-fit items-center rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${stage.className}`}
              >
                {stage.label}
              </span>
              {call.needsOutcome && <CallOutcomeActions id={call.entryId} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
