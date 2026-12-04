/**
 * Transactional emails (waitlist, auth and client invites) via Resend's REST API.
 *
 * Best-effort by design: if RESEND_API_KEY (or WAITLIST_FROM_EMAIL) is not
 * configured, or the send fails, these resolve to false without throwing so
 * they can never block a signup or an admin action. Uses a plain fetch (no
 * SDK dependency). Callers that need to know (the invite endpoint) get the
 * boolean; the signup endpoint ignores it.
 *
 * The templates speak the brand's light voice (the auth pages' form column):
 * mono eyebrow with a lime dot, uppercase display heading with the closing
 * words on a lime highlight, dark ink on a white card. Light-first is a
 * deliberate constraint, not a style choice: Gmail's dark mode force-inverts
 * email colors with no reliable opt-out, and dark-designed emails come out
 * worst (flipped to a washed-out light theme). A light design survives both
 * modes predictably. Email clients don't honour <style>/external CSS or
 * webfonts, so everything is inline and Arial/Courier New stand in for
 * IBM Plex.
 *
 * Required env to actually send:
 *   RESEND_API_KEY:      your Resend API key
 *   WAITLIST_FROM_EMAIL: verified sender, e.g. "Logbook.fit <hello@logbook.fit>"
 */

import { FOUNDING_PRICE } from "@/lib/landing-copy";
import { formatCallTime } from "@/lib/setup-call";

const RESEND_ENDPOINT = "https://api.resend.com/emails";

/**
 * Every alert-worthy mailer problem logs with this tag so one Vercel log
 * alert ("message contains [EMAIL_ALERT]") catches all of them. Without an
 * alert the failures are still one log search away, which is the whole
 * point: sends fail best-effort (silently, by design) and once burned us
 * with a week of dead email that nothing surfaced.
 */
const ALERT_TAG = "[EMAIL_ALERT]";

/**
 * True when `from` is a sender Resend will accept: `email@example.com` or
 * `Name <email@example.com>`, exactly one address. Catches the config bug
 * that broke production: two comma-separated addresses inside one <...>.
 */
function isValidFromField(from: string): boolean {
  const m = from.trim().match(/^(?:[^<>]*<([^<>]+)>|(\S+))$/);
  const addr = (m?.[1] ?? m?.[2])?.trim();
  return !!addr && /^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]{2,}$/.test(addr);
}

/**
 * Health check for the mailer config, shared by the send path and the admin
 * UI banner. Pure env inspection, never sends anything.
 */
export function emailConfigStatus():
  | { ok: true }
  | { ok: false; reason: string } {
  if (!process.env.RESEND_API_KEY) {
    return {
      ok: false,
      reason:
        "RESEND_API_KEY is not set: every email (waitlist, invites, password resets) is silently skipped.",
    };
  }
  const from = process.env.WAITLIST_FROM_EMAIL;
  if (!from) {
    return {
      ok: false,
      reason:
        "WAITLIST_FROM_EMAIL is not set: every email (waitlist, invites, password resets) is silently skipped.",
    };
  }
  if (!isValidFromField(from)) {
    return {
      ok: false,
      reason: `WAITLIST_FROM_EMAIL (currently "${from}") is not a valid sender. Use "email@example.com" or "Name <email@example.com>" with exactly one address. Resend rejects every send otherwise.`,
    };
  }
  return { ok: true };
}

const BG = "#f5f5f5";
const CARD = "#ffffff";
const PANEL = "#fafafa";
const BORDER = "#e5e5e5";
const INK = "#0a0a0a";
const MUTED = "#525252";
const FAINT = "#a3a3a3";
const LIME = "#c6f542";
const SANS = "Arial,Helvetica,sans-serif";
const MONO = "'Courier New',Courier,monospace";

const WAITLIST_FOOTER =
  "You&rsquo;re receiving this because you joined the waitlist at";

/**
 * Shared dark-card shell so every email renders as one family. `preheader`
 * is the hidden preview line inbox lists show next to the subject;
 * `content` is the card body between the header and footer rows;
 * `footerNote` is the "why you got this" line (defaults to the waitlist
 * one), the logbook.fit link is appended to whatever is passed. `badge` is
 * the mono label top right.
 */
function emailShell(
  preheader: string,
  content: string,
  footerNote: string = WAITLIST_FOOTER,
  badge: string = "Private beta"
): string {
  return `
  <div style="margin:0;padding:0;background:${BG};">
    <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">
      ${preheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BG};padding:48px 16px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${CARD};border:1px solid ${BORDER};border-radius:16px;overflow:hidden;">
          <tr><td height="4" style="background:${LIME};font-size:0;line-height:0;">&nbsp;</td></tr>
          <tr><td style="padding:36px 36px 8px 36px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td style="font-family:${MONO};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${MUTED};">
                  <span style="color:${LIME};">&#9679;</span>&nbsp; Logbook.fit
                </td>
                <td align="right" style="font-family:${MONO};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${FAINT};">
                  ${badge}
                </td>
              </tr>
            </table>
            <div style="height:28px;line-height:28px;font-size:0;">&nbsp;</div>
            ${content}
          </td></tr>
          <tr><td style="padding:0 36px 32px 36px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${BORDER};">
              <tr><td style="padding-top:20px;font-family:${MONO};font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:${FAINT};">
                Plan &middot; Train &middot; Check in
              </td></tr>
              <tr><td style="padding-top:12px;font-family:${SANS};font-size:11px;line-height:1.6;color:${FAINT};">
                ${footerNote}
                <a href="https://logbook.fit" style="color:${MUTED};text-decoration:none;">logbook.fit</a>.
              </td></tr>
            </table>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </div>`;
}

/**
 * Display heading in the landing-hero voice: uppercase, tight, with the
 * closing words picked out by a lime highlight. Highlight (dark ink on lime)
 * rather than lime text: lime on white fails contrast, and a saturated
 * background block survives Gmail's dark-mode color transform far better
 * than colored text does. `oneLine` keeps a short heading on a single
 * line instead of breaking before the highlight: no wrapping, and a size
 * that still fits a 375px-wide phone.
 */
function heading(plain: string, accentPart: string, oneLine = false): string {
  return `
            <h1 style="margin:0 0 16px 0;font-family:${SANS};font-size:${oneLine ? "26px;white-space:nowrap" : "30px"};line-height:1.15;font-weight:800;color:${INK};text-transform:uppercase;letter-spacing:-0.5px;">
              ${plain}${oneLine ? " " : "<br>"}<span style="background:${LIME};color:${INK};padding:0 8px;box-decoration-break:clone;-webkit-box-decoration-break:clone;">${accentPart}</span>
            </h1>`;
}

/** One numbered row of the "what happens next" list. */
function stepRow(num: string, text: string, last = false): string {
  const pad = last ? "padding:14px 0 0 0;" : "padding:14px 0;";
  const rule = last ? "" : `border-bottom:1px solid ${BORDER};`;
  return `
              <tr>
                <td width="36" valign="top" style="${pad}${rule}font-family:${MONO};font-size:12px;font-weight:700;letter-spacing:1px;color:${INK};">${num}</td>
                <td valign="top" style="${pad}${rule}font-family:${SANS};font-size:14px;line-height:1.5;color:${MUTED};">${text}</td>
              </tr>`;
}

/**
 * The welcome email's steps. Says what happens and why, never when: batches
 * go out when there's room for setup calls. Matches WAITLIST_NEXT_STEPS on
 * the confirmation screen.
 *
 * Sent once the confirmation card is finished (api/waitlist/welcome), so it
 * can fit what the coach did there: a coach who didn't book gets the booking
 * link as step 02; someone not coaching yet (never offered a call) gets the
 * plain version. A coach who booked gets no welcome: their invite covers it.
 */
function welcomeSteps(bookingUrl: string | null): [string, string][] {
  if (!bookingUrl) {
    return [
      ["01", "Nothing to fill in. Your spot in the queue is saved."],
      ["02", "We let coaches in a small batch at a time, so each one gets a setup call."],
      ["03", "When your spot opens, your invite comes to this inbox. On the call, we bring your programs across with you."],
    ];
  }
  return [
    ["01", "Nothing to fill in. Your spot in the queue is saved."],
    [
      "02",
      `Want in sooner? <a href="${bookingUrl}" style="color:${INK};font-weight:700;">Book a setup call</a> and your invite comes straight away.`,
    ],
    ["03", "Otherwise, your invite comes to this inbox when your spot opens. On the call, we bring your programs across with you."],
  ];
}

const WELCOME_REPLY = "Questions before then? Reply to this email. It comes straight to us.";

function welcomeHtml(bookingUrl: string | null): string {
  const steps = welcomeSteps(bookingUrl);
  return emailShell(
    bookingUrl
      ? "Your spot is saved. Book a setup call to get in straight away."
      : "We let coaches in a small batch at a time. Your invite will come to this inbox.",
    `${heading("You&rsquo;re on", "the list.")}
            <p style="margin:0 0 24px 0;font-family:${SANS};font-size:15px;line-height:1.65;color:${MUTED};">
              Thanks for joining the Logbook.fit private beta. Here&rsquo;s how it
              goes from here:
            </p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PANEL};border:1px solid ${BORDER};border-radius:12px;">
              <tr><td style="padding:8px 20px 20px 20px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                  ${steps.map(([n, step], i) => stepRow(n, step, i === steps.length - 1)).join("\n                  ")}
                </table>
              </td></tr>
            </table>
            <p style="margin:24px 0 16px 0;font-family:${SANS};font-size:15px;line-height:1.65;color:${MUTED};">
              ${FOUNDING_PRICE}
            </p>
            <p style="margin:0 0 32px 0;font-family:${SANS};font-size:15px;line-height:1.65;color:${MUTED};">
              ${WELCOME_REPLY}
            </p>`
  );
}

function welcomeText(bookingUrl: string | null): string {
  const steps = welcomeSteps(null).map(([n, step]) =>
    n === "02" && bookingUrl
      ? `  02  Want in sooner? Book a setup call and your invite comes straight away: ${bookingUrl}`
      : n === "03" && bookingUrl
        ? "  03  Otherwise, your invite comes to this inbox when your spot opens. On the call, we bring your programs across with you."
        : `  ${n}  ${step}`
  );
  return [
    "LOGBOOK.FIT · PRIVATE BETA",
    "",
    "You're on the list.",
    "",
    "Thanks for joining the Logbook.fit private beta. Here's how it goes from here:",
    "",
    ...steps,
    "",
    FOUNDING_PRICE,
    "",
    WELCOME_REPLY,
    "",
    "Plan · Train · Check in",
    "You're receiving this because you joined the waitlist at https://logbook.fit",
  ].join("\n");
}

/**
 * What the beta invite says about the setup call: either the call the coach
 * just booked (the webhook sends the invite on booking), or a link to book
 * one. Neither for someone who isn't offered a call.
 */
export interface InviteSetupCall {
  /** The booked call, shown in the coach's time zone */
  booked?: { startsAt: Date; timeZone?: string | null } | null;
  /** The booking page, for an invite sent before any call was booked */
  bookingUrl?: string | null;
}

const INVITE_INTRO =
  "Your spot in the Logbook.fit private beta just opened up. Create your coach account and your workspace comes ready with a starter exercise library.";

function bookedIntro(when: string): string {
  return `Your setup call is booked for ${when}. Create your coach account before then.`;
}

const INVITE_IMPORT_NUDGE =
  "Once you&rsquo;re in, import your program from the spreadsheet you coach from. Anything that doesn&rsquo;t come across, we&rsquo;ll fix together on the call.";

const INVITE_BOOK_LINE =
  "Next, pick a time for your setup call. We&rsquo;ll bring your programs across with you.";

function inviteHtml(inviteUrl: string, call: InviteSetupCall = {}): string {
  const when = call.booked
    ? formatCallTime(call.booked.startsAt, call.booked.timeZone)
    : null;
  const intro = when
    ? bookedIntro(`<strong style="color:${INK};">${when}</strong>`)
    : INVITE_INTRO;
  const after = when
    ? `<p style="margin:0 0 28px 0;font-family:${SANS};font-size:15px;line-height:1.65;color:${MUTED};">
              ${INVITE_IMPORT_NUDGE}
            </p>`
    : call.bookingUrl
      ? `<p style="margin:0 0 28px 0;font-family:${SANS};font-size:15px;line-height:1.65;color:${MUTED};">
              ${INVITE_BOOK_LINE}
              <a href="${call.bookingUrl}" style="color:${INK};font-weight:700;">Book your setup call&nbsp;&#8594;</a>
            </p>`
      : "";
  return emailShell(
    when
      ? "Your setup call is booked. Create your coach account before then."
      : "Your spot in the private beta just opened up. Create your coach account.",
    `${heading("Your invite", "is ready.")}
            <p style="margin:0 0 28px 0;font-family:${SANS};font-size:15px;line-height:1.65;color:${MUTED};">
              ${intro}
            </p>
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px 0;">
              <tr><td align="center" style="background:${LIME};border-radius:10px;">
                <a href="${inviteUrl}" style="display:inline-block;font-family:${SANS};font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#0a0a0a;text-decoration:none;padding:15px 32px;">
                  Create your account&nbsp;&nbsp;&#8594;
                </a>
              </td></tr>
            </table>
            ${after}
            <p style="margin:0 0 32px 0;font-family:${SANS};font-size:13px;line-height:1.65;color:${FAINT};">
              This link is yours alone and works once. If the button doesn&rsquo;t
              work, paste this into your browser:<br>
              <a href="${inviteUrl}" style="color:${MUTED};word-break:break-all;">${inviteUrl}</a>
            </p>`
  );
}

/** The HTML copy's entities, as plain text. */
function plain(html: string): string {
  return html.replace(/&rsquo;/g, "'");
}

function inviteText(inviteUrl: string, call: InviteSetupCall = {}): string {
  const when = call.booked
    ? formatCallTime(call.booked.startsAt, call.booked.timeZone)
    : null;
  const after = when
    ? ["", plain(INVITE_IMPORT_NUDGE)]
    : call.bookingUrl
      ? ["", plain(INVITE_BOOK_LINE), `Book your setup call: ${call.bookingUrl}`]
      : [];
  return [
    "LOGBOOK.FIT · PRIVATE BETA",
    "",
    "Your invite is ready.",
    "",
    when ? bookedIntro(when) : INVITE_INTRO,
    "",
    `Create your account: ${inviteUrl}`,
    ...after,
    "",
    "This link is yours alone and works once.",
    "",
    "Plan · Train · Check in",
    "You're receiving this because you joined the waitlist at https://logbook.fit",
  ].join("\n");
}

/**
 * Which setup-call reminder: "recent" is the daily one, a few days after
 * signup; "backlog" is the one-off send to people who joined before booking
 * existed, for whom skipping the queue is news.
 */
export type SetupCallNudgeKind = "recent" | "backlog";

const NUDGE_INTRO: Record<SetupCallNudgeKind, string> = {
  recent:
    "You joined the Logbook.fit waitlist a few days ago. You don&rsquo;t have to wait for a batch to open: book a setup call and your invite comes straight away.",
  backlog:
    "You joined the Logbook.fit waitlist a while back, and there&rsquo;s now a quicker way in. You don&rsquo;t have to wait for a batch to open: book a setup call and your invite comes straight away.",
};
const NUDGE_HOW =
  "Before the call, you create your account and import your program from the spreadsheet you coach from. On the call, we fix anything that didn&rsquo;t come across.";
const NUDGE_NO_ACTION =
  "Rather wait? There&rsquo;s nothing to do: your spot in the queue is saved, and this is the only reminder we&rsquo;ll send.";

function setupCallNudgeHtml(bookingUrl: string, kind: SetupCallNudgeKind): string {
  return emailShell(
    "Book a setup call and your invite comes straight away.",
    `${heading("Skip the", "queue.", true)}
            <p style="margin:0 0 16px 0;font-family:${SANS};font-size:15px;line-height:1.65;color:${MUTED};">
              ${NUDGE_INTRO[kind]}
            </p>
            <p style="margin:0 0 28px 0;font-family:${SANS};font-size:15px;line-height:1.65;color:${MUTED};">
              ${NUDGE_HOW}
            </p>
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px 0;">
              <tr><td align="center" style="background:${LIME};border-radius:10px;">
                <a href="${bookingUrl}" style="display:inline-block;font-family:${SANS};font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#0a0a0a;text-decoration:none;padding:15px 32px;">
                  Pick a time&nbsp;&nbsp;&#8594;
                </a>
              </td></tr>
            </table>
            <p style="margin:0 0 32px 0;font-family:${SANS};font-size:13px;line-height:1.65;color:${FAINT};">
              ${NUDGE_NO_ACTION}
            </p>`
  );
}

function setupCallNudgeText(bookingUrl: string, kind: SetupCallNudgeKind): string {
  return [
    "LOGBOOK.FIT · PRIVATE BETA",
    "",
    "Skip the queue.",
    "",
    plain(NUDGE_INTRO[kind]),
    "",
    plain(NUDGE_HOW),
    "",
    `Pick a time: ${bookingUrl}`,
    "",
    plain(NUDGE_NO_ACTION),
    "",
    "Plan · Train · Check in",
    "You're receiving this because you joined the waitlist at https://logbook.fit",
  ].join("\n");
}

/**
 * Coach names and notes are typed by people, and the client invite email
 * puts both in HTML. Escape them so a note can't inject markup.
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface ClientInviteEmail {
  coachName: string;
  note: string | null;
  inviteUrl: string;
  expiresAt: Date;
}

function inviteExpiryLabel(expiresAt: Date): string {
  return expiresAt.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

function clientInviteHtml({ coachName, note, inviteUrl, expiresAt }: ClientInviteEmail): string {
  const coach = escapeHtml(coachName);
  const firstName = escapeHtml(coachName.split(" ")[0]);
  const noteBlock = note
    ? `
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px 0;background:${PANEL};border:1px solid ${BORDER};border-left:3px solid ${LIME};border-radius:12px;">
              <tr><td style="padding:16px 20px;">
                <p style="margin:0 0 6px 0;font-family:${MONO};font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:${MUTED};">A note from ${firstName}</p>
                <p style="margin:0;font-family:${SANS};font-size:15px;line-height:1.6;color:${INK};">${escapeHtml(note).replace(/\n/g, "<br>")}</p>
              </td></tr>
            </table>`
    : "";
  return emailShell(
    `${coach} invited you to train with them on Logbook.fit.`,
    `${heading(`${coach} invited you`, "to train.")}
            <p style="margin:0 0 28px 0;font-family:${SANS};font-size:15px;line-height:1.65;color:${MUTED};">
              Logbook.fit is where ${firstName} sends your plan, you log your
              workouts, and the two of you check in on how it&rsquo;s going.
              Setting up takes about 30 seconds.
            </p>${noteBlock}
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px 0;">
              <tr><td align="center" style="background:${LIME};border-radius:10px;">
                <a href="${inviteUrl}" style="display:inline-block;font-family:${SANS};font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#0a0a0a;text-decoration:none;padding:15px 32px;">
                  Accept invite&nbsp;&nbsp;&#8594;
                </a>
              </td></tr>
            </table>
            <p style="margin:0 0 32px 0;font-family:${SANS};font-size:13px;line-height:1.65;color:${FAINT};">
              Already on Logbook.fit? Sign in from the link to accept. It works
              once and expires on ${inviteExpiryLabel(expiresAt)}. If the button
              doesn&rsquo;t work, paste this into your browser:<br>
              <a href="${inviteUrl}" style="color:${MUTED};word-break:break-all;">${inviteUrl}</a>
            </p>`,
    `You&rsquo;re receiving this because ${coach} invited you to train on`,
    "Invite"
  );
}

function clientInviteText({ coachName, note, inviteUrl, expiresAt }: ClientInviteEmail): string {
  const firstName = coachName.split(" ")[0];
  return [
    "LOGBOOK.FIT · INVITE",
    "",
    `${coachName} invited you to train.`,
    "",
    `Logbook.fit is where ${firstName} sends your plan, you log your workouts, and the two of you check in on how it's going. Setting up takes about 30 seconds.`,
    "",
    ...(note ? [`A note from ${firstName}:`, note, ""] : []),
    `Accept the invite: ${inviteUrl}`,
    "",
    `Already on Logbook.fit? Sign in from the link to accept. It works once and expires on ${inviteExpiryLabel(expiresAt)}.`,
    "",
    "Plan · Train · Check in",
    `You're receiving this because ${coachName} invited you to train on https://logbook.fit`,
  ].join("\n");
}

function passwordResetHtml(resetUrl: string): string {
  return emailShell(
    "Set a new password for your Logbook.fit account. This link works for 30 minutes.",
    `${heading("Reset your", "password.")}
            <p style="margin:0 0 28px 0;font-family:${SANS};font-size:15px;line-height:1.65;color:${MUTED};">
              Someone asked to reset the password for your Logbook.fit account.
              If that was you, set a new one below. The link works for
              30 minutes.
            </p>
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px 0;">
              <tr><td align="center" style="background:${LIME};border-radius:10px;">
                <a href="${resetUrl}" style="display:inline-block;font-family:${SANS};font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#0a0a0a;text-decoration:none;padding:15px 32px;">
                  Set new password&nbsp;&nbsp;&#8594;
                </a>
              </td></tr>
            </table>
            <p style="margin:0 0 32px 0;font-family:${SANS};font-size:13px;line-height:1.65;color:${FAINT};">
              Didn&rsquo;t ask for this? Ignore this email. Your password
              is unchanged. If the button doesn&rsquo;t work, paste this into
              your browser:<br>
              <a href="${resetUrl}" style="color:${MUTED};word-break:break-all;">${resetUrl}</a>
            </p>`,
    "You&rsquo;re receiving this because a password reset was requested for your account at"
  );
}

function passwordResetText(resetUrl: string): string {
  return [
    "LOGBOOK.FIT · PRIVATE BETA",
    "",
    "Reset your password.",
    "",
    "Someone asked to reset the password for your Logbook.fit account. If that was you, set a new one here (the link works for 30 minutes):",
    "",
    resetUrl,
    "",
    "Didn't ask for this? Ignore this email. Your password is unchanged.",
    "",
    "Plan · Train · Check in",
    "You're receiving this because a password reset was requested for your account at https://logbook.fit",
  ].join("\n");
}

/**
 * Shared sender. Resolves to true if the send was attempted and accepted,
 * false if skipped (unconfigured) or it failed. Never throws. The plain-text
 * part rides along for clients that prefer it and for spam-filter goodwill.
 */
async function sendEmail(
  to: string,
  subject: string,
  html: string,
  text: string
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.WAITLIST_FROM_EMAIL;

  if (!apiKey || !from) {
    // Not configured: the calling flow still succeeds, just without email.
    // Normal in dev; in production it means every email is dying quietly,
    // which is exactly what the alert tag exists to make loud.
    if (process.env.NODE_ENV === "production") {
      console.error(
        `${ALERT_TAG} Email "${subject}" skipped: mailer not configured (RESEND_API_KEY / WAITLIST_FROM_EMAIL missing).`
      );
    }
    return false;
  }

  // Fail fast on a malformed sender instead of collecting a Resend 422 per
  // send: the log then names the env var to fix, not just the symptom.
  if (!isValidFromField(from)) {
    console.error(
      `${ALERT_TAG} Email "${subject}" not sent: WAITLIST_FROM_EMAIL ("${from}") is not a valid sender. Use "email@example.com" or "Name <email@example.com>" with exactly one address.`
    );
    return false;
  }

  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to, subject, html, text }),
    });

    if (!res.ok) {
      console.error(
        `${ALERT_TAG} Email "${subject}" rejected by Resend:`,
        res.status,
        await res.text().catch(() => "")
      );
      return false;
    }
    return true;
  } catch (err) {
    console.error(`${ALERT_TAG} Email "${subject}" send error:`, err);
    return false;
  }
}

/**
 * Send the "you're on the list" confirmation after a landing-page signup.
 * With a booking link (a coach who was offered a call and didn't book), step
 * 02 offers the setup call; without one, it's the plain version.
 */
export function sendWaitlistWelcome(
  to: string,
  bookingUrl: string | null = null
): Promise<boolean> {
  return sendEmail(
    to,
    "You're on the Logbook.fit waitlist",
    welcomeHtml(bookingUrl),
    welcomeText(bookingUrl)
  );
}

const PREP_BODY =
  "You haven&rsquo;t created your account yet. Do it now and import your program from the spreadsheet you coach from, so the call is spent fixing whatever didn&rsquo;t come across.";
const PREP_LINK_NOTE =
  "It&rsquo;s the same link as in your invite: yours alone, and it works once.";

function setupCallPrepHtml(inviteUrl: string, when: string): string {
  return emailShell(
    "Create your Logbook.fit account before your setup call.",
    `${heading("Your call is", "coming up.")}
            <p style="margin:0 0 16px 0;font-family:${SANS};font-size:15px;line-height:1.65;color:${MUTED};">
              Your setup call is on <strong style="color:${INK};">${when}</strong>.
            </p>
            <p style="margin:0 0 28px 0;font-family:${SANS};font-size:15px;line-height:1.65;color:${MUTED};">
              ${PREP_BODY}
            </p>
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px 0;">
              <tr><td align="center" style="background:${LIME};border-radius:10px;">
                <a href="${inviteUrl}" style="display:inline-block;font-family:${SANS};font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#0a0a0a;text-decoration:none;padding:15px 32px;">
                  Create your account&nbsp;&nbsp;&#8594;
                </a>
              </td></tr>
            </table>
            <p style="margin:0 0 32px 0;font-family:${SANS};font-size:13px;line-height:1.65;color:${FAINT};">
              ${PREP_LINK_NOTE} If the button doesn&rsquo;t work, paste this into
              your browser:<br>
              <a href="${inviteUrl}" style="color:${MUTED};word-break:break-all;">${inviteUrl}</a>
            </p>`
  );
}

function setupCallPrepText(inviteUrl: string, when: string): string {
  return [
    "LOGBOOK.FIT · PRIVATE BETA",
    "",
    "Your call is coming up.",
    "",
    `Your setup call is on ${when}.`,
    "",
    plain(PREP_BODY),
    "",
    `Create your account: ${inviteUrl}`,
    "",
    plain(PREP_LINK_NOTE),
    "",
    "Plan · Train · Check in",
    "You're receiving this because you joined the waitlist at https://logbook.fit",
  ].join("\n");
}

const NO_SHOW_INVITE_LINE =
  "Your invite still works, so you can create your account and import your program before the new call.";
const NO_SHOW_FOOTNOTE =
  "Rather not? There&rsquo;s nothing to do, and you can reply to this email if something came up.";

function setupCallNoShowHtml(bookingUrl: string, when: string, invited: boolean): string {
  return emailShell(
    "We missed you on your setup call. Pick another time that suits you.",
    `${heading("Let&rsquo;s try", "another time.")}
            <p style="margin:0 0 16px 0;font-family:${SANS};font-size:15px;line-height:1.65;color:${MUTED};">
              We had your Logbook.fit setup call down for
              <strong style="color:${INK};">${when}</strong>, but couldn&rsquo;t
              connect. No problem: pick a time that works better.
            </p>
            ${
              invited
                ? `<p style="margin:0 0 28px 0;font-family:${SANS};font-size:15px;line-height:1.65;color:${MUTED};">
              ${NO_SHOW_INVITE_LINE}
            </p>`
                : `<div style="height:12px;line-height:12px;font-size:0;">&nbsp;</div>`
            }
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px 0;">
              <tr><td align="center" style="background:${LIME};border-radius:10px;">
                <a href="${bookingUrl}" style="display:inline-block;font-family:${SANS};font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#0a0a0a;text-decoration:none;padding:15px 32px;">
                  Pick a new time&nbsp;&nbsp;&#8594;
                </a>
              </td></tr>
            </table>
            <p style="margin:0 0 32px 0;font-family:${SANS};font-size:13px;line-height:1.65;color:${FAINT};">
              ${NO_SHOW_FOOTNOTE}
            </p>`
  );
}

function setupCallNoShowText(bookingUrl: string, when: string, invited: boolean): string {
  return [
    "LOGBOOK.FIT · PRIVATE BETA",
    "",
    "Let's try another time.",
    "",
    `We had your Logbook.fit setup call down for ${when}, but couldn't connect. No problem: pick a time that works better.`,
    ...(invited ? ["", NO_SHOW_INVITE_LINE] : []),
    "",
    `Pick a new time: ${bookingUrl}`,
    "",
    plain(NO_SHOW_FOOTNOTE),
    "",
    "Plan · Train · Check in",
    "You're receiving this because you joined the waitlist at https://logbook.fit",
  ].join("\n");
}

/**
 * After a setup call the coach didn't show up to, when the admin marks it
 * as a no-show and chooses to email them: a link to book another time. Sent
 * at most once per no-show (the admin route only sends on the change from
 * booked to no-show).
 */
export function sendSetupCallNoShow(
  to: string,
  bookingUrl: string,
  missed: { startsAt: Date; timeZone?: string | null },
  invited: boolean
): Promise<boolean> {
  const when = formatCallTime(missed.startsAt, missed.timeZone);
  return sendEmail(
    to,
    "Sorry we missed you: pick another time for your setup call",
    setupCallNoShowHtml(bookingUrl, when, invited),
    setupCallNoShowText(bookingUrl, when, invited)
  );
}

/**
 * The reminder before a booked setup call, to a coach who hasn't used their
 * invite yet (see lib/setup-call-emails.ts). Uses their existing invite link,
 * so the one in the invite email keeps working too.
 */
export function sendSetupCallPrep(
  to: string,
  inviteUrl: string,
  call: { startsAt: Date; timeZone?: string | null }
): Promise<boolean> {
  return sendEmail(
    to,
    "Before your setup call: create your Logbook.fit account",
    setupCallPrepHtml(inviteUrl, formatCallTime(call.startsAt, call.timeZone)),
    setupCallPrepText(inviteUrl, formatCallTime(call.startsAt, call.timeZone))
  );
}

/**
 * Send the beta invite with the single-use signup link. The caller surfaces
 * the boolean to the admin (a false means "copy the link and send it
 * yourself"), unlike the fire-and-forget welcome email.
 */
export function sendWaitlistInvite(
  to: string,
  inviteUrl: string,
  call: InviteSetupCall = {}
): Promise<boolean> {
  return sendEmail(
    to,
    call.booked
      ? "Your setup call is booked: here's your Logbook.fit invite"
      : "Your Logbook.fit invite is ready",
    inviteHtml(inviteUrl, call),
    inviteText(inviteUrl, call)
  );
}

/**
 * The one-time reminder to a waitlist coach who didn't book a setup call
 * (see lib/setup-call-nudge.ts). The caller surfaces the boolean: false
 * means "not sent", and the reminder is tried again on the next run.
 */
export function sendSetupCallNudge(
  to: string,
  bookingUrl: string,
  kind: SetupCallNudgeKind = "recent"
): Promise<boolean> {
  return sendEmail(
    to,
    setupCallNudgeSubject(kind),
    setupCallNudgeHtml(bookingUrl, kind),
    setupCallNudgeText(bookingUrl, kind)
  );
}

function setupCallNudgeSubject(kind: SetupCallNudgeKind): string {
  return kind === "backlog"
    ? "You can skip the Logbook.fit waitlist now"
    : "Want in sooner? Book your Logbook.fit setup call";
}

/** The reminder as it will be sent, for the admin's preview before a send. */
export function setupCallNudgePreview(
  bookingUrl: string,
  kind: SetupCallNudgeKind
): { subject: string; html: string } {
  return {
    subject: setupCallNudgeSubject(kind),
    html: setupCallNudgeHtml(bookingUrl, kind),
  };
}

/**
 * Email a coach's client invite. Like the beta invite, the caller surfaces
 * the boolean: false means "not sent: copy the link and share it yourself".
 */
export function sendClientInvite(
  to: string,
  invite: ClientInviteEmail
): Promise<boolean> {
  return sendEmail(
    to,
    `${invite.coachName} invited you to train on Logbook.fit`,
    clientInviteHtml(invite),
    clientInviteText(invite)
  );
}

/**
 * Send the password-reset link. Fire-and-forget from the caller's point of
 * view: the request endpoint answers identically whether or not an account
 * (or a configured mailer) exists, so nothing can be probed from timing the
 * boolean.
 */
export function sendPasswordReset(
  to: string,
  resetUrl: string
): Promise<boolean> {
  return sendEmail(
    to,
    "Reset your Logbook.fit password",
    passwordResetHtml(resetUrl),
    passwordResetText(resetUrl)
  );
}

/**
 * An alert to the people who run the product (see lib/operator-alerts.ts).
 * Plain on purpose: it is read on a phone, in a hurry.
 */
export function sendOperatorAlert(
  to: string[],
  subject: string,
  summary: string,
  detail: string
): Promise<boolean> {
  if (to.length === 0) return Promise.resolve(false);
  const html = `<div style="font-family:${SANS};font-size:14px;line-height:1.5;color:${INK};">
    <p style="margin:0 0 12px 0;">${escapeHtml(summary)}</p>
    <pre style="margin:0;padding:12px;background:${PANEL};border:1px solid ${BORDER};border-radius:8px;font-family:${MONO};font-size:12px;white-space:pre-wrap;word-break:break-word;">${escapeHtml(detail)}</pre>
  </div>`;
  return sendEmail(to.join(","), subject, html, `${summary}\n\n${detail}`);
}
