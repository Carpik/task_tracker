import nodemailer from "nodemailer";

const {
  SMTP_HOST,
  SMTP_PORT = "25",
  SMTP_SECURE = "false",
  SMTP_USER,
  SMTP_PASS,
  MAIL_FROM = "no-reply@dataart.com",
} = process.env;

// A single transport is created at startup when an SMTP host is configured.
// Supports relay1.dataart.com (host on port 25, no auth, secure=false) as well
// as authenticated/secure relays via the SMTP_* environment variables.
let transporter = null;
if (SMTP_HOST) {
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: SMTP_SECURE === "true",
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    // Bounded timeouts so a slow/unreachable relay never blocks the request
    // path for long (sending is fire-and-forget from the route handlers).
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 7000,
  });
  console.log(`[mail] SMTP configured: ${SMTP_HOST}:${SMTP_PORT}`);
} else {
  console.log("[mail] SMTP_HOST not set — verification links will be logged only.");
}

/**
 * Send a verification email. The link is always logged so the flow remains
 * testable even when the configured relay is unreachable. Never throws:
 * delivery failure must not fail sign-up/resend.
 */
export async function sendVerificationEmail(to, link) {
  console.log(`[mail] Verification link for ${to}: ${link}`);
  if (!transporter) return;
  try {
    await transporter.sendMail({
      from: MAIL_FROM,
      to,
      subject: "Verify your Task Tracker account",
      text:
        `Welcome to Task Tracker!\n\n` +
        `Please verify your email by opening this link within 24 hours:\n${link}\n\n` +
        `If you did not sign up, you can ignore this message.`,
      html:
        `<p>Welcome to Task Tracker!</p>` +
        `<p>Please verify your email within 24 hours:</p>` +
        `<p><a href="${link}">${link}</a></p>` +
        `<p>If you did not sign up, you can ignore this message.</p>`,
    });
    console.log(`[mail] Verification email sent to ${to}`);
  } catch (err) {
    console.warn(`[mail] Failed to send verification email to ${to}: ${err.message}`);
  }
}

/**
 * Send a password-reset email. Like verification, the link is always logged and
 * delivery failure never throws.
 */
export async function sendPasswordResetEmail(to, link) {
  console.log(`[mail] Password reset link for ${to}: ${link}`);
  if (!transporter) return;
  try {
    await transporter.sendMail({
      from: MAIL_FROM,
      to,
      subject: "Reset your Task Tracker password",
      text:
        `A password reset was requested for your account.\n\n` +
        `Open this link to choose a new password:\n${link}\n\n` +
        `If you did not request this, you can ignore this message.`,
      html:
        `<p>A password reset was requested for your account.</p>` +
        `<p>Open this link to choose a new password:</p>` +
        `<p><a href="${link}">${link}</a></p>` +
        `<p>If you did not request this, you can ignore this message.</p>`,
    });
    console.log(`[mail] Password reset email sent to ${to}`);
  } catch (err) {
    console.warn(`[mail] Failed to send password reset email to ${to}: ${err.message}`);
  }
}
