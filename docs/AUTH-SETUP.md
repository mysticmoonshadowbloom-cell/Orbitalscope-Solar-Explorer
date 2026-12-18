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


## Authenticated workspace API

All routes require a valid Better Auth session cookie. User-owned records are read and written inside a transaction that sets the PostgreSQL `app.user_id` session variable; RLS is enabled and forced on these tables.

- `GET /api/workspace/preferences` — read the current user's preferences.
- `PUT /api/workspace/preferences` — update display name, timezone and metric/imperial units.
- `GET /api/workspace/saved-objects` — list saved solar-system objects.
- `POST /api/workspace/saved-objects` — save or update an object (objectType, designation, label, notes).
- `DELETE /api/workspace/saved-objects?id=<uuid>` — delete only the current user's saved object.
- `GET /api/workspace/alerts` — list the current user's event alerts.
- `POST /api/workspace/alerts` — create/update an alert (eventType, eventKey, leadMinutes, enabled).
- `DELETE /api/workspace/alerts?id=<uuid>` — delete only the current user's alert.

The routes return 401 when there is no authenticated session. The SQL migration must be applied before using them.

## NASA data integrations

The Preview branch includes server-side read-only API routes:
- `GET /api/nasa/apod` — NASA Science APOD Basic feed (current endpoint; not the retired legacy APOD API).
- `GET /api/nasa/exoplanets` — NASA Exoplanet Archive TAP query.
- `GET /api/nasa/images?q=nebula` — NASA Image and Video Library search.
- `GET /api/nasa/space-weather` — NASA CCMC DONKI notifications for the recent seven-day window.

NASA API credentials remain server-side. DONKI uses `NASA_API_KEY` when configured and falls back to the rate-limited `DEMO_KEY` for initial testing. The APOD, Exoplanet Archive and NASA Image Library feeds do not require a browser-side secret. Cache headers reduce repeated upstream requests. NASA/JPL source links and data attribution should remain visible in the interface.
