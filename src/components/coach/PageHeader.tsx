import { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: string;
  /** Mono label above the title, as on the client's pages */
  eyebrow?: string;
  /** String subtitles render as uppercase tracked labels; pass a node for custom metadata styling */
  subtitle?: ReactNode;
  action?: ReactNode;
  /** Renders a small "‹ Clients" back link above the title. */
  breadcrumb?: { label: string; onClick: () => void };
  /** A face beside the title, for pages about one person */
  avatar?: ReactNode;
  /** Phones only: rendered full-width under the title row, for a primary
      action too wide to sit beside the name without wrapping it */
  mobileAction?: ReactNode;
}

export function PageHeader({ title, eyebrow, subtitle, action, breadcrumb, avatar, mobileAction }: PageHeaderProps) {
  const crumb = breadcrumb && (
    <button
      onClick={breadcrumb.onClick}
      className={cn(
        // Same gap on every page, so the way back sits apart from the title
        // whether or not a face is beside it
        'mb-4 sm:mb-5',
        'flex items-center gap-0.5 -ms-1.5 font-mono text-[11px] uppercase tracking-[0.12em] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 tap-target'
      )}
    >
      <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
      {breadcrumb.label}
    </button>
  );

  const heading = (
    <div className="min-w-0">
      {eyebrow && (
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground mb-1 antialiased">{eyebrow}</p>
      )}
      {/* Wrap on phones: beside the action block a truncated name has
          nowhere else on the page to be read in full */}
      <h1 className="text-2xl sm:text-3xl font-bold tracking-tight antialiased break-words sm:truncate">
        {title}
      </h1>
      {subtitle != null && (
        typeof subtitle === 'string' ? (
          <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-muted-foreground mt-1.5 antialiased">
            {subtitle}
          </p>
        ) : (
          <div className="mt-1.5">{subtitle}</div>
        )
      )}
    </div>
  );

  // With an avatar the crumb spans the page on its own row, and the actions
  // sit level with the face and name they act on. On a phone, a primary
  // button beside the face left the name one word per line and the subtitle
  // in a sliver: the identity keeps at least 14rem, so the actions drop to
  // their own row when the two don't fit, and a lone overflow menu stays put.
  if (avatar) {
    return (
      <div>
        {crumb}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex flex-[1_1_14rem] items-center gap-3 sm:gap-4 min-w-0">
            {avatar}
            {heading}
          </div>
          {action}
        </div>
        {mobileAction && <div className="mt-4 sm:hidden">{mobileAction}</div>}
      </div>
    );
  }

  // The crumb gets its own row here too, so the actions centre on the
  // heading block rather than sitting up at the eyebrow
  return (
    <div>
      {crumb}
      <div className="flex items-center justify-between gap-4">
        {heading}
        {action}
      </div>
    </div>
  );
}
