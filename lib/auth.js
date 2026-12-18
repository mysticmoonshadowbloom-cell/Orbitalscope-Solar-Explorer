import { betterAuth } from "better-auth";
import { Pool } from "pg";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for OrbitScope authentication.");

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000,
  ssl: { rejectUnauthorized: true }
});

async function sendEmail({ to, subject, text, html }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) throw new Error("Email delivery is not configured. Add RESEND_API_KEY and EMAIL_FROM in Vercel.");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, text, html })
  });
  if (!response.ok) throw new Error(`Email provider error: ${response.status}`);
}

const deploymentUrl = process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL}`
  : null;
const appUrl = process.env.BETTER_AUTH_URL || deploymentUrl || "http://localhost:5173";

export const auth = betterAuth({
  appName: "OrbitScope Solar Explorer",
  baseURL: appUrl,
  secret: process.env.BETTER_AUTH_SECRET,
  database: pool,
  trustedOrigins: [
    appUrl,
    ...(deploymentUrl && deploymentUrl !== appUrl ? [deploymentUrl] : []),
    ...(process.env.NODE_ENV === "production" ? [] : ["http://localhost:5173", "http://localhost:4173"])
  ],
  logger: {
    level: process.env.VERCEL_ENV === "production" ? "error" : "debug",
    log: (level, message) => {
      const safeMessage = String(message)
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/gi, "[redacted-email]")
        .replace(/([?&]token=)[^&\\s]+/gi, "$1[redacted]");
      const write = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
      write(`[OrbitScope Better Auth:${level}] ${safeMessage.slice(0, 400)}`);
    }
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    requireEmailVerification: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => sendEmail({
      to: user.email,
      subject: "Reset your OrbitScope password",
      text: `Open this secure link to reset your password: ${url}. If you did not request this, ignore this email.`,
      html: `<p>Reset your OrbitScope password.</p><p><a href="${url}">Reset password</a></p><p>If you did not request this, ignore this email.</p>`
    })
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
        console.warn("OrbitScope email verification is inactive until Resend is configured.");
        return;
      }
      await sendEmail({
        to: user.email,
        subject: "Verify your OrbitScope email",
        text: `Verify your OrbitScope email: ${url}`,
        html: `<p>Verify your OrbitScope email.</p><p><a href="${url}">Verify email</a></p>`
      });
    }
  },
  session: {
    expiresIn: 60 * 60 * 24 * 14,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: true, maxAge: 300 }
  },
  rateLimit: { enabled: true, window: 60, max: 10 }
});
