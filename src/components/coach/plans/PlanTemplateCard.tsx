import { useRef } from 'react';
import { UserAvatar } from '@/components/UserAvatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MoreVertical, Edit, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { WorkoutPlan } from '@/types';

interface PlanTemplateCardProps {
  plan: WorkoutPlan;
  clientCount: number;
  /** Names of clients on this plan: rendered as a mini-avatar stack when provided */
  clients?: { name: string; avatarUrl: string | null }[];
  onEdit: () => void;
  onDelete: () => void;
}

const MAX_AVATARS = 3;

/**
 * Plan template row: one line in the grouped Plans list.
 * Black name on the left, aligned mono stat columns on the right;
 * live templates show the clients on them as a mini-avatar stack.
 */
export function PlanTemplateCard({
  plan,
  clientCount,
  clients,
  onEdit,
  onDelete,
}: PlanTemplateCardProps) {
  const weeksLabel = plan.durationWeeks
    ? `${plan.durationWeeks} ${plan.durationWeeks === 1 ? 'week' : 'weeks'}`
    : null;
  const perWeekLabel = plan.workoutsPerWeek ? `${plan.workoutsPerWeek}×/week` : null;

  // "Edit Template" opened the editor while the menu was still closing, and
  // the menu's focus trap pulled focus back out: a keyboard user was left
  // behind the sheet. Open it once the menu has handed focus back to its
  // trigger instead, which is also where the sheet returns it on close.
  const openingEditor = useRef(false);

  // The name is the row's button: the one control a keyboard or screen
  // reader needs, and it lights the whole row when focused. The row's own
  // click is only a bigger pointer target. It used to be a role="button" row
  // with the actions menu nested inside, so Enter on "Actions" reached the
  // row as well and opened the editor on top of the menu: a keyboard user
  // could never get to Delete.
  return (
    <div
      onClick={onEdit}
      className={cn(
        'group flex items-center gap-3 sm:gap-4 px-3 sm:px-4 py-3 sm:py-3.5 cursor-pointer transition-colors',
        'hover:bg-muted/50 active:bg-muted/70',
        'has-[h3>button:focus-visible]:ring-2 has-[h3>button:focus-visible]:ring-inset has-[h3>button:focus-visible]:ring-ring'
      )}
    >
      {/* Name; stats collapse into a meta line under it on mobile */}
      <div className="flex-1 min-w-0">
        <h3 className="text-sm sm:text-[15px] font-bold tracking-tight leading-tight antialiased">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            className="block max-w-full truncate text-left group-hover:translate-x-0.5 transition-transform duration-150 focus-visible:outline-none"
          >
            {plan.name}
          </button>
        </h3>
        <p className="sm:hidden font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground tabular-nums mt-0.5 truncate antialiased">
          {[weeksLabel, perWeekLabel].filter(Boolean).join(' · ') || '–'}
        </p>
      </div>

      {/* Stat columns: fixed widths so they align down the list */}
      <span className="hidden sm:block w-[72px] text-right font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground font-medium tabular-nums antialiased shrink-0">
        {weeksLabel || '–'}
      </span>
      <span className="hidden sm:block w-[72px] text-right font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground font-medium tabular-nums antialiased shrink-0">
        {perWeekLabel || '–'}
      </span>

      {/* Usage: clients on the plan as a mini-avatar stack, volt dot marks it live */}
      <span className="w-auto sm:w-[84px] flex items-center justify-end shrink-0">
        {clientCount > 0 ? (
          clients && clients.length > 0 ? (
            // aria-label is not read on a plain span, so the names go in as
            // screen-reader text and the faces stay out of the way
            <span
              className="relative flex items-center -space-x-1.5"
              title={clients.map((c) => c.name).join(", ")}
            >
              <span className="sr-only">
                {`${clientCount} ${clientCount === 1 ? 'client' : 'clients'} on this plan: ${clients.map((c) => c.name).join(", ")}`}
              </span>
              {clients.slice(0, MAX_AVATARS).map(({ name, avatarUrl }, i) => (
                <UserAvatar
                  key={`${name}-${i}`}
                  name={name}
                  avatarUrl={avatarUrl}
                  className="w-6 h-6 ring-2 ring-card text-[10px]"
                />
              ))}
              {clients.length > MAX_AVATARS && (
                <span className="w-6 h-6 rounded-full ring-2 ring-card bg-muted flex items-center justify-center text-[9px] font-bold text-muted-foreground tabular-nums select-none" aria-hidden="true">
                  +{clients.length - MAX_AVATARS}
                </span>
              )}
              {/* volt live-dot on the stack's corner */}
              <span
                className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-brand ring-2 ring-card"
                aria-hidden="true"
              />
            </span>
          ) : (
            <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] tabular-nums antialiased">
              <span className="w-1.5 h-1.5 rounded-full bg-brand ring-2 ring-brand/25 shrink-0" aria-hidden="true" />
              <span className="font-medium text-foreground">
                {clientCount} {clientCount === 1 ? 'client' : 'clients'}
              </span>
            </span>
          )
        ) : (
          <span className="hidden sm:inline font-mono text-[10px] font-medium text-muted-foreground/50 antialiased" aria-hidden="true">{'–'}</span>
        )}
      </span>

      {/* Actions Menu */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 -mr-1 shrink-0 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 transition-opacity"
            onClick={(e) => e.stopPropagation()}
            aria-label={`Actions for ${plan.name}`}
          >
            <MoreVertical className="w-4 h-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onCloseAutoFocus={() => {
            if (!openingEditor.current) return;
            openingEditor.current = false;
            onEdit();
          }}
        >
          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); openingEditor.current = true; }}>
            <Edit className="w-4 h-4 mr-2" aria-hidden="true" />
            Edit Template
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={(e) => { e.stopPropagation(); onDelete(); }}
            className="text-destructive-text focus:text-destructive-text"
          >
            <Trash2 className="w-4 h-4 mr-2" aria-hidden="true" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
