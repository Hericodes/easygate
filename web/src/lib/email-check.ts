import { emailEnabled, emailFrom, layout, sendEmailWithReason, type SendResult } from "./email";

/** What an admin sees after "Send test email": where it went, from which address, and if it failed, why and what to do. */
export type EmailCheck = { ok: boolean; to: string; from: string; reason?: string; fix?: string; warning?: string };

const TEST_SENDER = /@resend\.dev>?$/i;

/** What to do about a refusal, in plain words, from Resend's status number and message. */
export function emailFix(result: Extract<SendResult, { ok: false }>, from: string) {
  const redeploy = "Then redeploy.";
  if (/domain/i.test(result.error) && /not verified|verify/i.test(result.error)) {
    return "Resend hasn't verified the domain in EMAIL_FROM. In Resend, open Domains and add the records it asks for, or correct EMAIL_FROM in Vercel.";
  }
  if (TEST_SENDER.test(from)) {
    return `The site is using Resend's test address, which only delivers to the Resend account's own email. Set EMAIL_FROM in Vercel to an address on your verified domain. ${redeploy}`;
  }
  switch (result.status) {
    case undefined:
      return "The site couldn't reach Resend. Try again in a minute, and check Resend's status page if it keeps happening.";
    case 401:
      return `The Resend API key is missing or wrong. Make a new one in Resend, and paste it into RESEND_API_KEY in Vercel. ${redeploy}`;
    case 403:
      return "Resend refused the request. Check that the API key is allowed to send and that the domain in EMAIL_FROM is verified in Resend.";
    case 400:
    case 422:
      return `Resend didn't accept the email's details. EMAIL_FROM in Vercel should look like: Look4Event <tickets@your-domain>. ${redeploy}`;
    case 429:
      return "You've reached a Resend sending limit. Wait and try again, or upgrade the Resend plan if it's the daily or monthly limit.";
    default:
      return result.status >= 500 ? "Resend is having a problem. Try again in a few minutes." : "Look at the reason above, or open the failed entry in Resend's Logs.";
  }
}

/** Sends one test email to `to` (the admin pressing the button) and says exactly what happened. */
export async function checkEmail(to: string): Promise<EmailCheck> {
  const from = emailFrom();
  if (!emailEnabled()) {
    return { ok: false, to, from, reason: "Email isn't set up: RESEND_API_KEY is missing.", fix: "Add RESEND_API_KEY in Vercel's Environment Variables (Production), then redeploy." };
  }
  const { html, text } = layout({
    heading: "Email is working",
    paragraphs: ["This is a test from the Look4Event admin page. If you can read it, the site can send email."],
  });
  const result = await sendEmailWithReason({ to, subject: "Look4Event test email", html, text });
  if (!result.ok) return { ok: false, to, from, reason: result.error, fix: emailFix(result, from) };
  return {
    ok: true,
    to,
    from,
    ...(TEST_SENDER.test(from)
      ? { warning: "But the site is using Resend's test address, so emails to anyone else will fail. Set EMAIL_FROM in Vercel to an address on your verified domain, then redeploy." }
      : {}),
  };
}
