import Link from 'next/link';
import { Check } from 'lucide-react';
import { WaitlistForm } from '@/components/landing/WaitlistForm';
import type { Offer } from '@/lib/offer';
import { cn } from '@/lib/utils';

/**
 * The public pages' call to action, whichever the offer is: the waitlist
 * form while coach signup is invite-only, a way straight into signup once it
 * is open. Same footprint either way, so the pages around it do not change.
 */
export function OfferCta({
  offer,
  campaign,
  showPromises = false,
  alignStartOnDesktop = false,
  variant = 'default',
}: {
  /** "pill": the homepage's centred closing section, see WaitlistForm */
  variant?: 'default' | 'pill';
  offer: Offer;
  /** Tags waitlist signups from this page, see WaitlistForm */
  campaign?: string;
  /** The hero shows the reassurances; the closing section does not */
  showPromises?: boolean;
  /** Centred on a phone, flush left from xl up: for the split hero */
  alignStartOnDesktop?: boolean;
}) {
  const promises = showPromises ? offer.copy.promises : undefined;

  if (offer.mode === 'waitlist') {
    return (
      <WaitlistForm
        campaign={campaign}
        promises={promises}
        alignStartOnDesktop={alignStartOnDesktop}
        variant={variant}
      />
    );
  }

  return (
    <div className={cn('space-y-2 text-center', alignStartOnDesktop && 'xl:text-left')}>
      <Link
        href="/signup"
        className={cn(
          'flex items-center justify-center antialiased transition-[background-color,transform] duration-150 ease-out-strong active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          variant === 'pill'
            ? 'mx-auto h-12 w-fit rounded-full bg-white px-6 text-sm font-medium text-neutral-950 hover:bg-white/90'
            : 'h-11 w-full rounded-md bg-brand px-6 text-sm font-bold uppercase tracking-wider text-brand-foreground hover:bg-brand/90'
        )}
      >
        Create your coach account
      </Link>
      {promises && (
        <ul
          className={cn(
            'flex flex-wrap justify-center gap-x-4 gap-y-1.5 pt-2 text-sm text-muted-foreground antialiased',
            alignStartOnDesktop && 'xl:justify-start'
          )}
        >
          {promises.map((promise) => (
            <li key={promise} className="flex items-center gap-1.5 whitespace-nowrap">
              <Check className="h-3.5 w-3.5 shrink-0 text-brand" strokeWidth={3} aria-hidden="true" />
              {promise}
            </li>
          ))}
        </ul>
      )}
      <p className="text-balance text-xs text-muted-foreground/80 antialiased">
        Already coaching here?{' '}
        <Link href="/login" className="underline underline-offset-2 transition-colors hover:text-foreground">
          Sign in
        </Link>
        . Training with a coach? Use the invite link they sent you.
      </p>
    </div>
  );
}
