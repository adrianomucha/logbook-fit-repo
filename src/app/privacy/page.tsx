import Link from 'next/link';
import {
  LegalPage,
  LegalSection,
  LegalList,
  Strong,
} from '@/components/legal/LegalPage';
import { pageMetadata } from '@/lib/seo';
import { SUPPORT_EMAIL } from '@logbook/shared/support';

// Bare title: the root layout's template appends "· Logbook.fit".
export const metadata = pageMetadata({
  title: 'Privacy Policy',
  description:
    'What Logbook.fit collects, why, who can see it, and how to reach us about your data.',
  path: '/privacy',
});

const CONTACT_EMAIL = SUPPORT_EMAIL;

/**
 * Plain-English privacy policy for the beta. Written to satisfy
 * CalOPPA (conspicuous policy, categories collected, Do Not Track disclosure)
 * without GDPR apparatus: the beta is US-only. Keep this page in sync with
 * what the app actually collects; it deliberately names specifics (check-in
 * ratings, waitlist attribution) rather than boilerplate categories.
 */
export default function PrivacyPage() {
  return (
    <LegalPage
      kicker="Legal"
      title="Privacy Policy"
      updated="December 3, 2026"
      toc={[
        'The short version',
        'What we collect',
        'Analytics and cookies',
        'Who can see your data',
        'How long we keep it',
        'Security',
        'Children',
        'California residents',
        'Changes to this policy',
        'Contact',
      ]}
    >
      <LegalSection title="The short version">
        <p>
          Logbook.fit is a workspace shared by a coach and their clients. We
          collect what the product needs to work (your account details, the
          training plans and check-ins you create) and almost nothing else. We{' '}
          <Strong>don&rsquo;t sell your data</Strong>, we don&rsquo;t run ad
          trackers, and the only people who see your training data are you and
          the coach or clients you&rsquo;re connected to. A few service
          providers process it on our behalf to run the product &mdash;
          including Anthropic, when a coach imports a plan spreadsheet
          that isn&rsquo;t in our template layout &mdash; and for nothing
          else.
        </p>
      </LegalSection>

      <LegalSection title="What we collect">
        <p>When you use Logbook.fit, we collect:</p>
        <LegalList
          items={[
            <>
              <Strong>Account information</Strong>: your name, email address,
              and password. Passwords are stored only as a salted hash; we
              never see or store the password itself.
            </>,
            <>
              <Strong>Coaching and training data</Strong>: workout plans,
              exercises, completed sets (weight, reps, notes), and exercises
              you flag to your coach.
            </>,
            <>
              <Strong>Check-in responses</Strong>: effort ratings, how your
              body feels, and any notes you write. This is wellness
              information, and we treat it as the most sensitive data in the
              product: it is visible only to you and your connected coach.
            </>,
            <>
              <Strong>Messages</Strong> between you and your coach or clients
              inside the app.
            </>,
            <>
              <Strong>Waitlist details</Strong>: if you join the waitlist, we
              store your email, your answer to the client-count question if
              you give one, and basic &ldquo;how you found us&rdquo; context
              (campaign tags from the link you clicked, or the referring
              site).
            </>,
            <>
              <Strong>Push notification tokens</Strong>: if you turn on
              notifications, your browser gives us a delivery address for
              them. It contains no personal information and is deleted when
              you turn notifications off.
            </>,
          ]}
        />
      </LegalSection>

      <LegalSection title="Analytics and cookies">
        <p>
          We use Vercel Web Analytics to count page views and understand
          roughly what devices people use. It is cookieless, does not track
          you across other sites, and reports to us only in aggregate.
        </p>
        <p>
          The only cookie we set is the session cookie that keeps you signed
          in. There are no advertising or third-party tracking cookies, which
          is why you don&rsquo;t see a cookie banner.
        </p>
        <p>
          Because we don&rsquo;t track you across sites in the first place,
          our service behaves the same whether or not your browser sends a
          &ldquo;Do Not Track&rdquo; signal.
        </p>
      </LegalSection>

      <LegalSection title="Who can see your data">
        <p>
          The product is built around one relationship, and access follows it:
        </p>
        <LegalList
          items={[
            <>
              <Strong>Your coach</Strong> (if you&rsquo;re a client) can see
              your training data, check-in responses, flags, and messages.
              That&rsquo;s the point of the product.
            </>,
            <>
              <Strong>Your clients</Strong> (if you&rsquo;re a coach) can see
              the plans and messages you share with them, and your name and
              profile details on their invite.
            </>,
            <>
              <Strong>Service providers</Strong> that run our infrastructure,
              such as hosting, database, and analytics (including Vercel), process
              data on our behalf to operate the service, and for no other
              purpose.
            </>,
            <>
              <Strong>Anthropic</Strong> (if you&rsquo;re a coach importing a
              plan) reads plan spreadsheets that aren&rsquo;t laid out like our
              template. When you upload one, we send its text contents &mdash;
              the words and numbers in its cells &mdash; to Anthropic&rsquo;s AI
              model, which processes them on our behalf only to read the plan
              for you to review. Files laid out like the template are read on
              our own servers and not sent. Before uploading, we suggest
              removing client names and health details from the file.
            </>,
            <>
              <Strong>Legal requirements</Strong>: we&rsquo;ll disclose data
              if a law, court order, or government request genuinely requires
              it.
            </>,
          ]}
        />
        <p>
          We do not sell your personal information, and we do not share it
          with third parties for their own marketing.
        </p>
      </LegalSection>

      <LegalSection title="How long we keep it">
        <p>
          We keep your data while your account is active. You can delete your
          account yourself from the account menu (your name and email are
          removed; workouts and check-ins you shared with a coach stay in
          their history as “Deleted account”). When a coach deletes their
          account, their plans and exercise library are deleted too, except
          the workouts their clients already logged, which stay in each
          client&rsquo;s history. If you&rsquo;d rather we do it,
          or want everything gone, email us at{' '}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="font-medium text-foreground underline underline-offset-4 hover:text-brand"
          >
            {CONTACT_EMAIL}
          </a>{' '}
          and we&rsquo;ll take care of it. Waitlist emails are kept until you
          ask to be removed or we wind down the waitlist.
        </p>
        <p>
          Note for clients: your coach may keep their own records of your
          training outside Logbook.fit. Those are theirs, not ours, and this
          policy doesn&rsquo;t cover them.
        </p>
      </LegalSection>

      <LegalSection title="Security">
        <p>
          All traffic is encrypted in transit over HTTPS, passwords are
          hashed, and access to production data is limited to what operating
          the service requires. No system is perfectly secure, and during a
          beta the honest promise is care, not perfection. If we ever learn
          of a breach affecting your data, we&rsquo;ll tell you promptly.
        </p>
      </LegalSection>

      <LegalSection title="Children">
        <p>
          Logbook.fit is not directed to children under 13, and we
          don&rsquo;t knowingly collect personal information from them. If
          you believe a child under 13 has an account, contact us and
          we&rsquo;ll delete it.
        </p>
      </LegalSection>

      <LegalSection title="California residents">
        <p>
          You can ask us what personal information we hold about you, ask us
          to delete it, or ask questions about this policy, at the same email as
          below, and we don&rsquo;t treat you differently for asking. We
          don&rsquo;t sell personal information, so there is nothing to opt
          out of.
        </p>
      </LegalSection>

      <LegalSection title="Changes to this policy">
        <p>
          The product is in beta and this policy will evolve with it. When it
          changes, we&rsquo;ll update the date at the top of this page, and
          for meaningful changes we&rsquo;ll tell you in the app or by email.
        </p>
      </LegalSection>

      <LegalSection title="Contact">
        <p>
          Questions about this policy or your data:{' '}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="font-medium text-foreground underline underline-offset-4 hover:text-brand"
          >
            {CONTACT_EMAIL}
          </a>
          . See also our{' '}
          <Link
            href="/terms"
            className="font-medium text-foreground underline underline-offset-4 hover:text-brand"
          >
            Terms of Service
          </Link>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
