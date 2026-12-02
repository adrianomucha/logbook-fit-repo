import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Check, ChevronDown, X } from 'lucide-react';
import { OfferCta } from '@/components/landing/OfferCta';
import { ImageSlot } from '@/components/landing/ImageSlot';
import { SheetToPlan } from '@/components/landing/SheetToPlan';
import { RosterPreview } from '@/components/landing/RosterPreview';
import { RevealScope } from '@/components/landing/RevealScope';
import { HomeHeader, PillLink } from '@/components/landing/HomeChrome';
import { ScrollText } from '@/components/landing/ScrollText';
import { faqJsonLd, type FaqItem } from '@/components/landing/FaqSection';
import { clientNeeds, getOffer } from '@/lib/offer';
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, absoluteUrl } from '@/lib/seo';

/** The page's canvas colour: an off-white with a trace of the brand's green. */
const CANVAS = '#f4f5f1';

// Title/description/OG for this route come from the root layout: the landing
// page *is* the site root, so duplicating them here would only create two
// places to keep in sync. The canonical, though, lives here rather than in the
// layout: layout metadata is inherited by every child route, and a canonical
// of '/' on /privacy or /login marks those pages as duplicates of the homepage.
export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

// The page's canvas is a soft off-white, not the body's pure white. Without
// this a phone's browser bar sits as a brighter strip above it.
export const viewport: Viewport = {
  themeColor: CANVAS,
};

// Waitlist or open signup, and whether the iPhone app is in the store. Read
// once from the environment: the page is still static.
const OFFER = getOffer();

/**
 * The objections a coach has before handing over their email: who it's for,
 * why not the big platforms, switching, the client side, price, timing and
 * data. Plain-text answers, so the FAQPage JSON-LD below carries the same
 * words and an answer engine can quote them.
 */
const FAQ: FaqItem[] = [
  {
    q: 'Who is Logbook.fit for?',
    a: 'Independent coaches who write their own programs and run their own check-ins, whether that’s five clients or thirty. It isn’t a workout log for people training on their own.',
  },
  {
    q: 'How is it different from Trainerize or TrueCoach?',
    a: 'It’s built around one question: which client needs you today? Your roster is ranked by who’s at risk, whose check-in is due and who’s waiting on your reply, so a quiet client shows up before they cancel. It doesn’t track nutrition or take payments, so if you need those, a bigger platform is the better fit.',
  },
  {
    q: 'Can I bring my programs from a spreadsheet?',
    a: 'Yes. Upload the Excel or CSV file you coach from. Logbook.fit reads your layout and shows you every week before anything is saved, so you don’t retype a thing.',
    link: { href: '/spreadsheet-migration', label: 'How importing works' },
  },
  {
    q: 'What do my clients need?',
    a: clientNeeds(!!OFFER.appStoreUrl),
    ...(OFFER.appStoreUrl ? { link: { href: OFFER.appStoreUrl, label: 'Logbook.fit on the App Store' } } : {}),
  },
  {
    q: 'What does it cost?',
    a: OFFER.copy.price,
  },
  OFFER.copy.nextStep,
  {
    q: 'Who can see my clients’ data?',
    a: 'You and the clients you coach, and nobody else. We don’t sell data or run ad trackers.',
    link: { href: '/privacy', label: 'Privacy Policy' },
  },
];

/**
 * Structured data for the homepage. Tells Google what Logbook.fit is
 * (a product, not a blog), which entity owns the domain, and what to show in
 * the knowledge panel / sitelinks, none of which is inferable from a hero
 * that leads with a point of view rather than a product category.
 */
const JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: {
        '@type': 'ImageObject',
        url: absoluteUrl('/icon-512.png'),
        width: 512,
        height: 512,
      },
      description: SITE_DESCRIPTION,
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      url: SITE_URL,
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      publisher: { '@id': `${SITE_URL}/#organization` },
      inLanguage: 'en-US',
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE_URL}/#software`,
      name: SITE_NAME,
      url: SITE_URL,
      applicationCategory: 'BusinessApplication',
      applicationSubCategory: 'Personal training and coaching software',
      operatingSystem: 'Web browser, iOS, Android',
      description: SITE_DESCRIPTION,
      publisher: { '@id': `${SITE_URL}/#organization` },
      // No aggregateRating: the product is pre-launch and has no reviews.
      // Inventing one is exactly what Google's spam policies penalise.
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
        description: OFFER.copy.structured.description,
        availability: OFFER.copy.structured.availability,
      },
      featureList: [
        'Multi-week workout plan builder',
        'Workout plan import from Excel and CSV',
        'Structured client check-in loop',
        'Urgency-sorted coach dashboard',
        'Custom exercise library',
        'Invite-based client onboarding',
        'Progress and completion tracking',
      ],
    },
    faqJsonLd(FAQ, `${SITE_URL}/#faq`),
  ],
};

/**
 * The opening statement, read word by word on scroll (see ScrollText): the
 * problem, why it gets missed, and what the product does about it. Three
 * short paragraphs, each one a single thought.
 */
const STATEMENT = [
  'Clients rarely quit out of nowhere. They go quiet first: a skipped session, a check‑in left unanswered, a week without a message.',
  'With a full roster, the quiet ones are the easiest to miss. Nothing in a spreadsheet or a group chat tells you who has stopped showing up.',
  'Logbook.fit does. It ranks your roster by who needs you today, so you reach out while there is still time to.',
] as const;

/**
 * The two sides of the filter. Row N on the left and row N on the right are a
 * pair (a real roster vs training alone, writing plans vs logging workouts,
 * outgrowing the spreadsheet vs happy in it).
 */
const AUDIENCE = [
  {
    title: 'Built for',
    icon: Check,
    items: [
      'Independent coaches with a real roster',
      'You write the plans and run the check‑ins',
      'Outgrowing spreadsheets and WhatsApp',
    ],
  },
  {
    title: 'Not for',
    icon: X,
    items: [
      'Lifters training on their own',
      'Anyone who just wants a workout log',
      'Coaches happy with their spreadsheet',
    ],
  },
] as const;

type Row = { title: string; body: string };

const CHECK_IN_LOOP: Row[] = [
  {
    title: 'Coach sends a check-in',
    body: 'One tap opens a structured check-in for the client. No chasing, no copy-pasted questions.',
  },
  {
    title: 'Client responds',
    body: 'Effort rating, how their body feels, and notes, captured in seconds, right after training.',
  },
  {
    title: 'Coach reviews in context',
    body: 'The response lands next to flagged exercises from the past week, so nothing gets read in isolation.',
  },
  {
    title: 'Coach replies and adjusts',
    body: 'Send feedback and mark “I’ll adjust the plan.” The loop closes where the plan lives.',
  },
];

// Spreadsheet import is left out: it has a whole section of its own below.
const COACH_FEATURES: Row[] = [
  {
    title: 'Urgency-sorted dashboard',
    body: 'Clients ranked by who needs attention most: at-risk, check-in due, awaiting response, on track.',
  },
  {
    title: 'Workout plan builder',
    body: 'Multi-week plans with a visual week/day sidebar. Duplicate, reorder, and copy across days.',
  },
  {
    title: 'Exercise library',
    body: 'Your own library with categories, default prescriptions, and coaching notes.',
  },
  {
    title: 'Invite-based onboarding',
    body: 'Send a link with a personal note. They sign up already connected, your words waiting in chat.',
  },
];

const CLIENT_FEATURES: Row[] = [
  {
    title: 'Today focus view',
    body: 'Exactly what’s scheduled today, with the coach’s notes front and center.',
  },
  {
    title: 'Live workout execution',
    body: 'Tap through sets, override weight and reps on the fly, and flag what doesn’t feel right.',
  },
  {
    title: 'A direct line to the coach',
    body: 'Flags and check-ins turn into focused conversations, not another group chat.',
  },
  {
    title: 'Progress at a glance',
    body: 'Completion history and weekly progress without digging through spreadsheets.',
  },
];

/**
 * Stagger for scroll reveals: marks an element and delays it against its
 * neighbours. The steps shrink as they go, so a group lands as one motion
 * and not as a metronome.
 */
const STAGGER = [0, 70, 120, 160, 190];
function reveal(order = 0) {
  return {
    'data-reveal': '',
    style: { '--reveal-delay': `${STAGGER[Math.min(order, STAGGER.length - 1)]}ms` } as React.CSSProperties,
  };
}

/** Section heading: sentence case, medium weight, one thought per line. */
const H2 = 'text-balance text-[1.75rem] font-medium leading-[1.2] tracking-tight antialiased sm:text-[2.375rem]';
const LEAD = 'mt-5 max-w-lg text-pretty text-lg leading-relaxed text-muted-foreground antialiased';

/**
 * The page's list shape: a name on the left, what it means on the right,
 * hairlines between. `numbered` adds the step number, for the loop.
 */
function Rows({ rows, numbered = false }: { rows: Row[]; numbered?: boolean }) {
  return (
    <dl className="divide-y divide-black/[0.07] border-t border-black/[0.07]">
      {rows.map((row, i) => (
        <div
          key={row.title}
          {...reveal(i)}
          className="grid gap-x-8 gap-y-1 py-5 sm:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]"
        >
          <dt className="flex gap-3 font-medium antialiased">
            {numbered && (
              <span className="font-mono text-sm tabular-nums leading-6 text-muted-foreground" aria-hidden="true">
                {String(i + 1).padStart(2, '0')}
              </span>
            )}
            {row.title}
          </dt>
          <dd className="text-pretty text-muted-foreground antialiased">{row.body}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function HomePage() {
  // The "signed-in visitors go straight to /coach" bounce lives in middleware
  // (see src/middleware.ts). Reading cookies() here opted the page into dynamic
  // rendering, so every crawler hit (and every real visitor) paid a server
  // round trip for markup that never changes. Statically prerendered, it now
  // ships from the CDN edge, which is the single biggest TTFB/LCP win available
  // to this page.
  const cta = OFFER.copy.midCta;

  return (
    <RevealScope className="relative isolate overflow-x-clip text-foreground">
      <script
        type="application/ld+json"
        // Serialised from a literal defined in this file, no user input reaches it.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
      />

      {/* The canvas: an off-white with three soft washes of colour that stay
          put while the page scrolls over them. They are the page's only
          decoration, so every section above them is transparent. */}
      <div className="pointer-events-none fixed inset-0 -z-10" style={{ backgroundColor: CANVAS }} aria-hidden="true">
        <div className="absolute -left-[12vw] top-[8vh] h-[70vh] w-[55vw] rounded-full bg-[hsl(74_70%_62%/0.34)] blur-[110px]" />
        <div className="absolute -right-[10vw] top-[38vh] h-[60vh] w-[45vw] rounded-full bg-[hsl(150_30%_70%/0.26)] blur-[120px]" />
        <div className="absolute bottom-[-20vh] left-[25vw] h-[50vh] w-[50vw] rounded-full bg-white/70 blur-[100px]" />
      </div>

      <HomeHeader cta={cta} />

      {/* One <main> around every content section, so the h1 and the primary
          call to action sit inside the document's main landmark. */}
      <main>
        {/* Hero: the promise on the left, the product on the right. The
            headline promises a ranked roster, so the roster sits beside it
            as the proof. Below lg the two stack, copy first: on a phone the
            ask has to land before the scroll.

            The roster is tall, and on desktop it is meant to be: it runs
            past the fold and fades out, so the first screen ends mid-list
            and the page reads as carrying on. */}
        <section className="mx-auto grid w-full max-w-6xl items-start gap-x-16 gap-y-14 px-5 pb-10 pt-28 sm:px-8 sm:pt-36 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:pt-40">
          <div className="min-w-0 lg:pt-24">
            <h1
              className="animate-enter text-balance text-[2.75rem] font-medium leading-[1.04] tracking-[-0.035em] antialiased sm:text-6xl lg:text-[4rem]"
            >
              Your quietest client is your next cancellation.
              {/* The h1 states a problem, which is what earns the read, but
                  it names no product or category. This completes it for a
                  crawler and for a screen reader landing cold. */}
              <span className="sr-only">
                {' '}
                Logbook.fit, retention-first coaching software for independent
                coaches.
              </span>
            </h1>
            <p
              className="animate-enter mt-6 max-w-md text-pretty text-lg leading-relaxed text-muted-foreground antialiased sm:text-xl sm:leading-relaxed"
              style={{ animationDelay: '70ms' }}
            >
              Clients go quiet weeks before they quit. Logbook.fit ranks your
              roster by who needs you today.
            </p>
            <div id="hero-cta" className="animate-enter mt-9" style={{ animationDelay: '140ms' }}>
              <PillLink href={cta.href}>{cta.label}</PillLink>
            </div>
            <p
              className="animate-enter mt-5 flex items-center gap-2 text-sm text-muted-foreground antialiased"
              style={{ animationDelay: '180ms' }}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
              {OFFER.copy.heroEyebrow}
            </p>
          </div>

          <RosterPreview
            className="animate-enter min-w-0 [animation-delay:220ms]"
            panelClassName="rounded-[1.75rem] border-black/[0.06] shadow-[0_40px_80px_-30px_rgb(20_30_10/0.28)] lg:max-h-[640px] lg:[mask-image:linear-gradient(to_bottom,#000_82%,transparent)]"
          />
        </section>

        {/* The statement. A lot of air above and below on purpose: it is the
            one place the page asks to be read slowly. */}
        <section className="mx-auto max-w-3xl px-5 py-28 sm:px-8 sm:py-44">
          <ScrollText paragraphs={STATEMENT} />
        </section>

        {/* Check-in loop: how the ranking above gets its signal. The two
            photo sections share one shape, mirrored: heading, photo, rows.
            Stacked on a phone that is the reading order. */}
        <section className="mx-auto grid max-w-6xl items-center gap-x-16 gap-y-10 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-2">
          <div>
            <div {...reveal()}>
              <h2 className={H2}>
                A loop.
                <br />
                Not a group chat.
              </h2>
              <p className={LEAD}>
                A focused, contextual conversation that lives right inside the
                client workspace, not buried in WhatsApp.
              </p>
            </div>
            <div className="mt-10">
              <Rows rows={CHECK_IN_LOOP} numbered />
            </div>
          </div>
          {/* A coach reading a client's check-in on his phone between
              sessions, with the review card over the photo: her notes and
              the exercise she flagged that week, side by side. */}
          <ImageSlot
            label="The check-in review"
            src="/landing/checkin-gym.webp"
            alt="A coach in a gym reading a client's check-in on his phone: her notes about heavy Romanian deadlifts and a tight lower back, with the exercise she flagged that week beside them"
            className="aspect-[4/5] rounded-[1.75rem] shadow-[0_40px_80px_-40px_rgb(20_30_10/0.35)] max-lg:row-start-1"
            objectPosition="8% center"
            hideCaption
            reveal
          />
        </section>

        {/* For clients: the same shape, mirrored. */}
        <section className="mx-auto grid max-w-6xl items-center gap-x-16 gap-y-10 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-2">
          {/* A client on the bench between sets, phone in hand, with the
              exercise card from the Today view over the photo. */}
          <ImageSlot
            label="Between sets"
            src="/landing/client-between-sets.webp"
            alt="A client sitting on a gym bench between sets, logging a set on her phone: the Dumbbell Goblet Squat card shows two of three sets done and the coach's cue to keep the chest tall"
            className="aspect-[4/5] rounded-[1.75rem] shadow-[0_40px_80px_-40px_rgb(20_30_10/0.35)]"
            hideCaption
            reveal
          />
          <div>
            <div {...reveal()}>
              <h2 className={H2}>
                Their side.
                <br />
                They&rsquo;ll actually use it.
              </h2>
              <p className={LEAD}>
                An early warning only works if the data arrives. Your clients get
                an app worth opening.
              </p>
            </div>
            <div className="mt-10">
              <Rows rows={CLIENT_FEATURES} />
            </div>
          </div>
        </section>

        {/* For coaches: the rest of the toolkit. No photo here on purpose:
            the roster already opened the page. Centred, as the pause between
            the two-column sections and the import demo. */}
        <section className="mx-auto max-w-3xl px-5 py-20 sm:px-8 sm:py-28">
          <div {...reveal()} className="text-center">
            <h2 className={H2}>
              The right client.
              <br />
              At the right time.
            </h2>
            <p className={`${LEAD} mx-auto`}>
              No manual triage. A workspace that surfaces who needs you, and the
              tools to act on it.
            </p>
          </div>
          <div className="mt-12">
            <Rows rows={COACH_FEATURES} />
          </div>
        </section>

        {/* Spreadsheet import: switching cost is the reason a coach who
            agrees with everything above still doesn't move, so it gets a
            demo of its own. */}
        <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
          <div {...reveal()} className="mx-auto max-w-2xl text-center">
            <h2 className={H2}>
              Already in a spreadsheet?
              <br />
              Bring it with you.
            </h2>
            <p className={`${LEAD} mx-auto`}>
              Upload the Excel or CSV you coach from. Logbook.fit reads your
              layout and shows you every week before it saves, so a client can
              train from your program the same day.
            </p>
          </div>
          <div {...reveal(1)} className="mt-12">
            <SheetToPlan />
          </div>
          <div className="mt-8 flex justify-center">
            <PillLink href="/spreadsheet-migration" size="sm">
              How importing works
            </PillLink>
          </div>
        </section>

        {/* Who it's for: the filter. Naming who this isn't for is what makes
            the right coach feel it was built for them specifically. Two
            columns rather than prose: the section is about a line between
            two groups, so it is shaped like one. */}
        <section className="mx-auto max-w-4xl px-5 py-20 sm:px-8 sm:py-28">
          <h2 {...reveal()} className={`${H2} text-center`}>
            Deliberately
            <br />
            not for everyone.
          </h2>
          <div className="mt-12 grid gap-x-16 gap-y-10 sm:grid-cols-2">
            {AUDIENCE.map((group, g) => {
              const built = g === 0;
              return (
                <div key={group.title} {...reveal(g + 1)}>
                  <h3 className="flex items-center gap-2.5 pb-4 font-medium antialiased">
                    <span
                      className={`grid h-6 w-6 place-items-center rounded-full ${
                        built ? 'bg-brand text-brand-foreground' : 'border border-black/15 text-muted-foreground'
                      }`}
                    >
                      <group.icon className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
                    </span>
                    {group.title}
                  </h3>
                  <ul className="divide-y divide-black/[0.07] border-t border-black/[0.07]">
                    {group.items.map((item) => (
                      <li
                        key={item}
                        className={`text-pretty py-4 antialiased ${
                          built
                            ? 'text-foreground'
                            : 'text-muted-foreground line-through decoration-muted-foreground/40 decoration-1'
                        }`}
                      >
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
          <div {...reveal(3)} className="mt-12 flex flex-col items-center gap-4 text-center">
            <p className="text-lg font-medium antialiased">Sound like you?</p>
            <PillLink href={cta.href}>{cta.label}</PillLink>
          </div>
        </section>

        {/* Questions. Native <details>, so every answer is in the HTML for
            crawlers and answer engines, and works without JS. Heading on the
            left, where it stays put while the list scrolls past. */}
        <section className="mx-auto grid max-w-5xl gap-x-16 gap-y-8 px-5 pb-28 pt-20 sm:px-8 sm:pb-40 sm:pt-28 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
          <h2 {...reveal()} className={`${H2} lg:sticky lg:top-28 lg:self-start`}>
            Before you join.
          </h2>
          <div {...reveal(1)} className="divide-y divide-black/[0.07] border-y border-black/[0.07]">
            {FAQ.map(({ q, a, link }) => (
              // faq-item: the answer's height animates open where the browser
              // can do it (see globals.css). The padding is on the summary,
              // so the whole band is the tap target.
              <details key={q} className="faq-item group">
                <summary className="flex cursor-pointer touch-manipulation list-none items-center justify-between gap-6 py-5 marker:hidden [&::-webkit-details-marker]:hidden">
                  <h3 className="text-pretty text-lg font-medium antialiased">{q}</h3>
                  <ChevronDown
                    className="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-200 ease-out-strong group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="max-w-xl text-pretty pb-6 leading-relaxed text-muted-foreground antialiased">
                  {a}
                  {link && (
                    <>
                      {' '}
                      <Link
                        href={link.href}
                        className="font-medium text-foreground underline decoration-foreground/30 underline-offset-4 transition-colors hover:decoration-foreground active:decoration-foreground"
                      >
                        {link.label}
                      </Link>
                    </>
                  )}
                </p>
              </details>
            ))}
          </div>
        </section>

        {/* The close: the page's one dark screen, and its one form. A full
            viewport tall so it arrives as a change of scene, with the ask in
            the middle of it. The footer links live at its foot: there is no
            separate footer to scroll to after the form. */}
        <section
          id="waitlist"
          className="dark relative isolate flex min-h-[100svh] scroll-mt-0 flex-col overflow-hidden bg-neutral-950 text-foreground"
        >
          {/* A lime horizon behind the heading, the only colour on the screen */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[70%]"
            style={{
              background:
                'radial-gradient(55% 45% at 50% 0%, hsl(74 95% 56% / 0.16), transparent 70%)',
            }}
            aria-hidden="true"
          />
          <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-5 pb-10 pt-28 text-center sm:px-8">
            <h2 className="text-balance text-4xl font-medium tracking-tight antialiased sm:text-5xl">
              {OFFER.copy.closingTitle.join(' ')}.
            </h2>
            <p className="mx-auto mt-4 max-w-md text-pretty text-lg text-muted-foreground antialiased">
              {OFFER.copy.closingBody.home}
            </p>
            <div className="mt-9">
              <OfferCta offer={OFFER} variant="pill" showPromises />
            </div>
          </div>

          <footer className="mx-auto w-full max-w-6xl px-5 pb-8 sm:px-8">
            <nav
              aria-label="Footer"
              className="flex flex-wrap items-center justify-center gap-x-6 text-sm text-muted-foreground antialiased"
            >
              {[
                { href: '/spreadsheet-migration', label: 'Spreadsheet import' },
                { href: '/privacy', label: 'Privacy' },
                { href: '/terms', label: 'Terms' },
                { href: '/support', label: 'Support' },
                { href: '/login', label: 'Sign in' },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="inline-flex min-h-11 items-center underline-offset-4 transition-colors hover:text-foreground hover:underline active:text-foreground"
                >
                  {item.label}
                </Link>
              ))}
              {OFFER.appStoreUrl && (
                <a
                  href={OFFER.appStoreUrl}
                  rel="noopener"
                  className="inline-flex min-h-11 items-center underline-offset-4 transition-colors hover:text-foreground hover:underline active:text-foreground"
                >
                  iPhone app
                </a>
              )}
            </nav>
            <p className="mt-2 text-center text-xs text-muted-foreground/70 antialiased">
              © 2026 Logbook.fit
            </p>
          </footer>
        </section>
      </main>
    </RevealScope>
  );
}
