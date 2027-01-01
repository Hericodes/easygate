import { isDeletedEmail } from "./deleted-account";
import { SITE, siteUrl } from "./site";

/**
 * Sends email through Resend (https://resend.com) when RESEND_API_KEY is set.
 * Without it (local development), emails are printed to the server console instead, links included,
 * so every flow can still be tried.
 */
export const emailEnabled = () => Boolean(process.env.RESEND_API_KEY);

/** The address emails are sent from. */
export const emailFrom = () => process.env.EMAIL_FROM?.trim() || `${SITE.name} <onboarding@resend.dev>`;

export type Email = { to: string; subject: string; html: string; text: string; replyTo?: string };

/** What happened to one email. `error` is short and safe to show the organizer (never the API key). */
export type SendResult = { ok: true } | { ok: false; error: string; /** Resend's answer; missing if it couldn't be reached. */ status?: number };

const RESEND = "https://api.resend.com";
const headers = () => ({ Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" });
const body = (email: Email) => ({
  from: emailFrom(),
  to: [email.to],
  subject: email.subject,
  html: email.html,
  text: email.text,
  ...(email.replyTo ? { reply_to: email.replyTo } : {}),
});

async function failure(res: Response): Promise<SendResult> {
  const raw = await res.text().catch(() => "");
  let message = raw;
  try {
    message = (JSON.parse(raw) as { message?: string }).message ?? raw;
  } catch {}
  console.error("Email failed", res.status, raw);
  return { ok: false, status: res.status, error: `Email service said ${res.status}${message ? `: ${message}` : ""}`.slice(0, 200) };
}

async function sendOne(email: Email): Promise<SendResult> {
  if (isDeletedEmail(email.to)) return { ok: true }; // the account is gone: nobody to tell
  try {
    const res = await fetch(`${RESEND}/emails`, { method: "POST", headers: headers(), body: JSON.stringify(body(email)) });
    return res.ok ? { ok: true } : await failure(res);
  } catch (err) {
    console.error("Email failed", err);
    return { ok: false, error: "Couldn't reach the email service" };
  }
}

/** Sends one email. Never throws: a failed email must not break the action that triggered it. */
export async function sendEmail(email: Email): Promise<boolean> {
  if (isDeletedEmail(email.to)) return true;
  if (!emailEnabled()) {
    console.log(`\n[email to ${email.to}] ${email.subject}\n${email.text}\n`);
    return false;
  }
  return (await sendOne(email)).ok;
}

/** Like sendEmail, but says why it failed (for the admin's email check). Needs RESEND_API_KEY. */
export const sendEmailWithReason = (email: Email): Promise<SendResult> => sendOne(email);

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Sends up to 100 emails in one request (Resend's batch), one result per email, in order. Never throws.
 * If the batch is refused as a whole for something other than being busy, they're tried one by one, so one
 * bad address doesn't stop the rest. Without RESEND_API_KEY they're printed and count as sent.
 */
export async function sendEmails(emails: Email[]): Promise<SendResult[]> {
  if (!emails.length) return [];
  const live = emails.filter((e) => !isDeletedEmail(e.to));
  if (live.length < emails.length) {
    // Deleted accounts count as done; the rest keep their places.
    const sent = await sendEmails(live);
    return emails.map((e) => (isDeletedEmail(e.to) ? { ok: true } : sent.shift()!));
  }
  if (!emailEnabled()) {
    for (const e of emails) console.log(`\n[email to ${e.to}] ${e.subject}\n${e.text}\n`);
    return emails.map(() => ({ ok: true }));
  }
  if (emails.length === 1) return [await sendOne(emails[0])];
  let res: Response;
  try {
    res = await fetch(`${RESEND}/emails/batch`, { method: "POST", headers: headers(), body: JSON.stringify(emails.map(body)) });
  } catch (err) {
    console.error("Email batch failed", err);
    return emails.map(() => ({ ok: false, error: "Couldn't reach the email service" }));
  }
  if (res.ok) return emails.map(() => ({ ok: true }));
  const failed = await failure(res);
  if (res.status === 429 || res.status >= 500) return emails.map(() => failed);
  const results: SendResult[] = [];
  for (const [i, e] of emails.entries()) {
    if (i) await pause(550); // Resend allows about 2 requests a second
    results.push(await sendOne(e));
  }
  return results;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** "Look4Event · In partnership with Avenz Lab", for every email's footer (the partner linked when we have its site). */
function partnerLine() {
  const { name, url } = SITE.partner;
  const partner = url ? `<a href="${esc(url)}" style="color:#8a8073">${esc(name)}</a>` : esc(name);
  return `${esc(SITE.name)} · In partnership with ${partner}`;
}

/**
 * A plain, readable email: heading, paragraphs, an optional button and an optional detail table.
 * Inline styles only, because email apps ignore stylesheets.
 */
export function layout(input: {
  heading: string;
  paragraphs: string[];
  button?: { label: string; href: string };
  details?: [string, string][];
  /** A list of linked items (e.g. several events), each with a line under it. */
  links?: { label: string; note?: string; href: string }[];
  footer?: string;
}) {
  const url = (href: string) => (href.startsWith("http") ? href : siteUrl() + href);
  const html = `<!doctype html><html><body style="margin:0;background:#f5efe6;font-family:Arial,Helvetica,sans-serif;color:#1f1a14">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5efe6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fffcf7;border:1px solid #e6dccd;border-radius:14px">
<tr><td style="padding:24px 28px 8px;font-size:13px;letter-spacing:2px;color:#6e6558">LOOK4EVENT</td></tr>
<tr><td style="padding:4px 28px 8px;font-size:24px;line-height:1.25;font-family:Georgia,serif">${esc(input.heading)}</td></tr>
${input.paragraphs.map((p) => `<tr><td style="padding:8px 28px;font-size:15px;line-height:1.55">${esc(p)}</td></tr>`).join("")}
${
  input.details?.length
    ? `<tr><td style="padding:8px 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e6dccd">${input.details
        .map(
          ([k, v]) =>
            `<tr><td style="padding:8px 0;font-size:13px;color:#6e6558;border-bottom:1px solid #e6dccd">${esc(k)}</td><td align="right" style="padding:8px 0;font-size:14px;border-bottom:1px solid #e6dccd;font-weight:bold">${esc(v)}</td></tr>`,
        )
        .join("")}</table></td></tr>`
    : ""
}
${(input.links ?? [])
  .map(
    (l) =>
      `<tr><td style="padding:6px 28px"><a href="${esc(url(l.href))}" style="display:block;border:1px solid #e6dccd;border-radius:10px;padding:12px 14px;text-decoration:none;color:#1f1a14"><span style="font-size:15px;font-weight:bold;color:#7a0bc2">${esc(l.label)} &rarr;</span>${
        l.note ? `<br><span style="font-size:13px;color:#6e6558">${esc(l.note)}</span>` : ""
      }</a></td></tr>`,
  )
  .join("")}
${
  input.button
    ? `<tr><td style="padding:16px 28px 8px"><a href="${esc(url(input.button.href))}" style="display:inline-block;background:#9c0ef7;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px">${esc(input.button.label)}</a></td></tr>`
    : ""
}
<tr><td style="padding:16px 28px 6px;font-size:12px;line-height:1.5;color:#6e6558">${esc(
    input.footer ?? `Questions? Reply to this email or write to ${SITE.supportEmail}.`,
  )}</td></tr>
<tr><td style="padding:0 28px 22px;font-size:11px;line-height:1.5;color:#8a8073">${partnerLine()}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    input.heading,
    "",
    ...input.paragraphs,
    ...(input.details?.length ? ["", ...input.details.map(([k, v]) => `${k}: ${v}`)] : []),
    ...(input.links?.length ? input.links.flatMap((l) => ["", l.label, ...(l.note ? [l.note] : []), url(l.href)]) : []),
    ...(input.button ? ["", `${input.button.label}: ${url(input.button.href)}`] : []),
    "",
    input.footer ?? `Questions? Write to ${SITE.supportEmail}.`,
    `${SITE.name} · In partnership with ${SITE.partner.name}`,
  ].join("\n");
  return { html, text };
}
