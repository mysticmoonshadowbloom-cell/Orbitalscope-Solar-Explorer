# OrbitScope Solar Explorer — Implementation Status

Updated: 2026-12-18

## Current delivery baseline
- React + Vite + Three.js frontend.
- GitHub repository connected to Vercel project `orbitscope-solar-explorer`.
- Preview deployment previously reached READY at commit `ecdf1464dbb3db76e907400aebd23578c654c031`.
- Existing 3D solar-system scene is an educational illustration, not a to-scale ephemeris.
- Existing asteroid tracker opens NASA JPL CNEOS CAD JSON directly. It does not embed or proxy the API.
- Existing authentication is not implemented.

## Changes in this work branch
- Replaced the December-only Sky Calendar seed list with recurring reference windows across the year.
- Month and event-type filters now work together.
- Added clearer warnings that recurring dates are approximate and that exact annual peak UTC, local visibility, moon phase, radiant altitude and local-time conversion are not yet computed.
- Build workflow now runs for `feature/**` branches as well as `main`.

## Work still required before production
1. **Astronomy data layer:** implement a server-side, documented integration strategy for JPL Horizons, CNEOS, MPC and ESA NEOCC where terms and API policies permit. Store source, retrieval timestamp, units, uncertainty and object identifiers. Do not expose API keys in browser code.
2. **Live object positions:** replace illustrative positions with timestamped ephemerides; show epoch, coordinate frame, units and uncertainty. Preserve an explicit educational fallback mode.
3. **Taxonomy:** add distinct schemas for asteroid spectral/composition classes, orbital families and dynamical groups; comet dynamical classes and parent bodies; meteoroid streams and parent bodies. Do not conflate composition with orbit family.
4. **Sky events:** calculate annual event instants, local timezone conversion, start/peak/end windows, radiant altitude and moon conditions for the selected observing location. Keep meteor-shower radiants separate from ground-impact recovery locations.
5. **Fireball/meteorite records:** map only confirmed reported fireball or meteorite recovery records, with source confidence and uncertainty. Never assign predicted impact points to meteor showers.
6. **Alerts:** implement opt-in reminders for verified predictable events. Do not promise advance alerts for sudden fireballs.
7. **Authentication and authorization:** select a supported backend, configure secure server-side sessions, email verification and password reset, rate limiting, CSRF protections and database row-level security. No client-only password storage.
8. **Operational readiness:** accessibility, mobile browser testing, dependency/security review, error monitoring, backup/restore, privacy policy and data-source attribution.

## External prerequisites / gates
- A supported backend and database must be provisioned and approved.
- Email verification and password-reset flows require a verified sender/domain and mail delivery configuration.
- Any API credentials must be stored as server-side environment variables in the hosting platform.
- Location-based sky visibility requires explicit user location permission or manual location selection.
- Production deployment remains gated on user approval and successful security/testing review.

## Known limitations — do not represent as complete
- No live astronomy feed is active.
- No secure login/signup/forgot-password implementation is active.
- No push/email alerts are active.
- The current 3D model is illustrative and not scientifically positioned.
- Calendar entries are approximate recurring reference windows, not year-specific predictions.
