import Link from 'next/link';
import { SUPPORT_EMAIL } from '@logbook/shared/support';
import { LegalPage, LegalSection, LegalList, Strong } from '@/components/legal/LegalPage';
import { pageMetadata } from '@/lib/seo';

// Bare title: the root layout's template appends "· Logbook.fit".
export const metadata = pageMetadata({
  title: 'Support',
  description:
    'How to reach Logbook.fit, and quick answers on signing in, your coach, your plan and deleting your account.',
  path: '/support',
});

const LINK =
  'font-medium text-foreground underline underline-offset-4 hover:text-brand';

/**
 * The support page: the App Store listing's Support URL, and the Support link
 * in the footers and in both apps' settings. Apple requires it to carry a
 * working way to reach us, so the email comes first and the rest is the
 * handful of questions that would otherwise become an email.
 *
 * Reuses the legal pages' frame so the public small print reads as one set.
 */
export default function SupportPage() {
  return (
    <LegalPage
      kicker="Support"
      kickerHref="/support"
      title="Help and contact"
      toc={[
        'Contact us',
        'Trouble signing in',
        'Questions about your training',
        'Leaving your coach',
        'Deleting your account',
        'Your data',
      ]}
    >
      <LegalSection title="Contact us">
        <p>
          Email{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className={LINK}>
            {SUPPORT_EMAIL}
          </a>
          . A person reads every message. It helps to write from the address
          you sign in with, and to say whether you are a coach or a client and
          whether you are on the website or the iPhone app.
        </p>
      </LegalSection>

      <LegalSection title="Trouble signing in">
        <LegalList
          items={[
            <>
              <Strong>Forgot your password?</Strong>{' '}
              <Link href="/forgot-password" className={LINK}>
                Reset it here
              </Link>
              . The link is emailed to the address on your account, so check
              spam if it does not arrive.
            </>,
            <>
              <Strong>Clients join from an invite.</Strong> Your coach sends
              you a link, and the account you create from it is already
              connected to them. If the link has expired, ask your coach for a
              new one.
            </>,
            <>
              <Strong>Still stuck?</Strong> Email us from the address you
              signed up with and we will sort it out.
            </>,
          ]}
        />
      </LegalSection>

      <LegalSection title="Questions about your training">
        <p>
          Your plan, your exercises and your check-ins are written by your
          coach, not by Logbook.fit. If something in your plan looks wrong or
          you want it changed, message your coach in the app. We can help with
          the app itself: something not saving, not loading, or not behaving
          the way it should.
        </p>
      </LegalSection>

      <LegalSection title="Leaving your coach">
        <p>
          A client can stop working with a coach from Settings, under Account.
          Your assigned plan is removed and messaging closes for both of you.
          Your workout history stays on your account.
        </p>
      </LegalSection>

      <LegalSection title="Deleting your account">
        <p>
          Open Settings, go to Account, and choose Delete account, on the
          website or in the iPhone app. It removes your name and email
          everywhere and cannot be undone. If you cannot sign in, email us
          from the address on the account and we will delete it for you.
        </p>
      </LegalSection>

      <LegalSection title="Your data">
        <p>
          What we collect and who can see it is in the{' '}
          <Link href="/privacy" className={LINK}>
            Privacy Policy
          </Link>
          . To get a copy of your data or ask a question about it, email the
          same address.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
