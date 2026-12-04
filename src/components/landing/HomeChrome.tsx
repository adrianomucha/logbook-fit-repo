'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Logo } from '@/components/brand/LogoMark';
import { cn } from '@/lib/utils';

/** The homepage's one button shape: a quiet pill with a chevron. */
export function PillLink({
  href,
  children,
  className,
  size = 'md',
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <Link
      href={href}
      className={cn(
        'inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-black/[0.06] bg-white/80 font-medium text-foreground antialiased shadow-sm shadow-black/[0.04] backdrop-blur transition-[background-color,transform,box-shadow] duration-150 ease-out-strong hover:bg-white hover:shadow-md hover:shadow-black/[0.06] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        size === 'md' ? 'h-12 pl-5 pr-4 text-base' : 'h-11 pl-4 pr-3 text-sm',
        className
      )}
    >
      {children}
      <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}

/**
 * The homepage header: fixed, with only a fade of the canvas behind it, so
 * the page scrolls under the logo. The hero carries the call to action
 * itself, so the header's copy of it only appears once the hero's button has
 * scrolled away (it watches `#hero-cta`), and on a phone it takes the place
 * of "Sign in" rather than squeezing in beside it.
 *
 * The whole header steps aside for the closing section (`#waitlist`): that
 * screen is dark, it is the call to action, and it has its own sign-in link.
 */
export function HomeHeader({ cta }: { cta: { label: string; href: string } }) {
  const [pastHero, setPastHero] = useState(false);
  const [atClose, setAtClose] = useState(false);

  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const observers: IntersectionObserver[] = [];

    const heroCta = document.getElementById('hero-cta');
    if (heroCta) {
      const observer = new IntersectionObserver(([entry]) => {
        // Only "scrolled past", never "not reached yet"
        setPastHero(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      });
      observer.observe(heroCta);
      observers.push(observer);
    }

    const close = document.getElementById('waitlist');
    if (close) {
      // A strip the header's height at the top of the screen: the header
      // goes as the dark section slides in under it.
      const observer = new IntersectionObserver(([entry]) => setAtClose(entry.isIntersecting), {
        rootMargin: '0px 0px -90% 0px',
      });
      observer.observe(close);
      observers.push(observer);
    }

    return () => observers.forEach((observer) => observer.disconnect());
  }, []);

  return (
    <header
      className={cn(
        'pointer-events-none fixed inset-x-0 top-0 z-40 transition-[opacity,visibility] duration-300 ease-out-strong',
        atClose ? 'invisible opacity-0' : 'visible opacity-100'
      )}
    >
      {/* The canvas colour, fading out: enough for the logo to stay legible
          over whatever is scrolling under it, without drawing a bar. */}
      <div
        className="absolute inset-x-0 top-0 -z-10 h-24 bg-gradient-to-b from-[#f4f5f1] via-[#f4f5f1]/80 to-transparent sm:h-28"
        aria-hidden="true"
      />
      <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-8 sm:py-5">
        <span className="pointer-events-auto">
          <Logo markSize={24} />
        </span>
        <div className="pointer-events-auto flex items-center gap-2">
          <Link
            href="/login"
            className={cn(
              'min-h-11 items-center rounded-full px-4 text-sm font-medium text-muted-foreground antialiased transition-colors hover:text-foreground active:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              pastHero ? 'hidden sm:inline-flex' : 'inline-flex'
            )}
          >
            Sign in
          </Link>
          <span
            className={cn(
              // `invisible` also takes it out of the tab order while hidden
              'transition-[opacity,transform,visibility] duration-300 ease-out-strong',
              pastHero ? 'visible opacity-100' : 'invisible translate-y-1 opacity-0 max-sm:hidden'
            )}
          >
            <PillLink href={cta.href} size="sm">
              {cta.label}
            </PillLink>
          </span>
        </div>
      </div>
    </header>
  );
}
