# OrbitScope authentication setup

## Implemented
- Better Auth email/password server and browser client.
- Private workspace gate with create-account, sign-in, sign-out and show/hide password.
- Forgot-password and token-based reset-password screens.
- PostgreSQL connection using the Neon pooled DATABASE_URL.
- Health endpoint: GET /api/health.
- SQL migration for Better Auth tables and user-owned preferences, saved objects and event alerts.
- Resend email delivery hooks for password reset and verification.

## Required database migration
Open the dedicated OrbitScope Neon project (not LoreAtlas or Science Explorer), open SQL Editor, and run the entire file:
database/migrations/001_better_auth_and_user_data.sql

Authentication will not work until this migration has been applied. The application does not automatically create tables at runtime.

## Vercel secrets
Already integrated: DATABASE_URL (pooled) and DATABASE_URL_UNPOOLED (direct).

BETTER_AUTH_SECRET is configured separately for Development, Preview and Production.

To enable actual verification and reset emails, add these encrypted environment variables in Vercel:
- RESEND_API_KEY — API key for a verified Resend account.
- EMAIL_FROM — sender identity verified by that Resend account, e.g. OrbitScope <accounts@your-domain.example>.

Until those email settings are added, sign-up is allowed without enforced email verification. Password reset will return an explicit delivery configuration error rather than falsely reporting that an email was sent.

## Validate
1. Apply the SQL migration.
2. Open the Preview deployment and visit /api/health. Expect status=ok and database=connected.
3. Create an account with an email address you control.
4. Add Resend settings, redeploy Preview, then verify email and test password reset.
5. Sign out and sign in again; refresh the page to confirm session persistence.

Production has not been deployed or released by this change. Keep all secrets out of GitHub and browser-side variables.
