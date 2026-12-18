# OrbitScope Solar Explorer — Implementation Audit

**Audit date:** 2026-12-18  
**Repository:** `mysticmoonshadowbloom-cell/Orbitalscope-Solar-Explorer`  
**Audited ref:** `feature/auth-foundation`  
**Latest implementation commits:** `526035c`, `e104d69`  
**Scope:** Read-only code inspection. No production resources modified.

## Status definitions
- **Partial:** a prototype, UI, static data, external link or backend foundation exists, but the complete requirement is not implemented.
- **Not started:** no meaningful implementation found in the audited branch.
- **Needs testing:** code exists but end-to-end behaviour, data accuracy or delivery is not verified.
- **Complete:** acceptance criteria are implemented and tested. No major astronomy module currently qualifies as complete.

## Feature-by-feature status

| Requirement | Status | Evidence / gap |
|---|---|---|
| Responsive React/Vite application shell | Partial | React/Vite and responsive CSS exist; Android device testing not evidenced. |
| Interactive 3D Solar System | Partial | Three.js scene, selectable bodies, drag rotation, zoom and pause/resume exist. Current body list and positions are illustrative, not a complete accurate ephemeris model. |
| Sun and eight planets | Partial | Sun and eight planets are included in the 3D scene; relative scale/orbits are not physically scaled. |
| Dwarf planets | Partial | Pluto, Ceres, Eris, Haumea and Makemake now appear in the illustrative object catalogue; ephemeris-backed positions and verified full fact sheets remain pending. |
| Planet detail panels | Partial | Added searchable NASA-referenced fact sheets for all eight planets and five IAU-recognized dwarf planets, including diameter, mass where sourced, gravity where sourced, day/year, mean solar distance, moons, atmosphere and interior. Scientific completeness, data-version review and UI tests remain pending. |
| Live orbital positions / JPL Horizons | Partial | Server-side Horizons vector adapter and manual lookup screen added for selected planets/Pluto. Not yet connected to 3D scene; returned vectors and query parameters require live Preview validation. |
| Asteroid / NEO tracker | Partial | NASA NeoWs server proxy and in-app close-approach list added, with date-window and NASA hazard-flag filters, source links and private watchlist save action. Preview end-to-end feed test and orbit/uncertainty visualization remain pending. |
| Potentially hazardous asteroid classification | Not started | No authoritative classification workflow or data model found. |
| Asteroid orbit visualization and uncertainty | Not started | No live orbital elements/uncertainty integration. |
| Comet tracker | Partial | Added JPL SBDB Query API server adapter and in-app catalogue with orbital elements, epoch/source context and JPL detail links. Needs live Preview response validation and search/detail refinement. |
| Meteor shower calendar | Partial | Static recurring shower windows exist; no year-specific ephemerides or live radiant/visibility calculation. |
| Meteoroid taxonomy / parent bodies | Not started | No structured stream taxonomy found. |
| Fireball reports | Partial | Added CNEOS Fireball API proxy and in-app record list. Geographic map rendering and location completeness checks remain pending. |
| Meteorite recovery map | Partial | Added NASA Open Data meteorite-landings proxy and coordinate-based world plotting. Dataset provenance and classification should be reviewed; not all records necessarily represent independently re-verified recovery coordinates. |
| Local sky visibility | Partial | Added device-permission/manual coordinates and JPL Horizons topocentric azimuth/altitude samples for the Sun, Moon and eight planets; weather, terrain and light pollution are not modelled. |
| Astronomy calendar | Partial | USNO year-specific seasons, primary lunar phases and global solar-eclipse dates are integrated; recurring meteor-shower windows remain typical reference periods, not exact yearly peak predictions. |
| Local time and UTC conversion | Not started | No location/timezone-based event conversion found in the app. |
| Orbital measurements and unit conversion | Partial | Some static AU and km/s values are displayed; no comprehensive live orbital-elements table or unit converter. |
| NASA APOD | Needs testing | Server route and dashboard UI exist; earlier preview API smoke test returned HTTP 200, but current commit deployment and ongoing feed behaviour need retest. |
| NASA Exoplanet Archive | Needs testing | Server route and table UI exist; earlier preview API smoke test returned HTTP 200. |
| NASA Image and Video Library | Needs testing | Server route, search form and result cards exist; earlier preview API smoke test returned HTTP 200. |
| NASA DONKI space-weather notifications | Needs testing | Server route and UI exist; earlier preview API smoke test returned HTTP 200. Records are published notifications, not predictive alerts. |
| JPL / MPC / ESA integrations | Partial | JPL SBDB, CNEOS Fireball and Horizons adapters now exist; MPC and ESA NEOCC adapters remain pending. |
| English + Tamil technical terms | Partial | Some Tamil labels exist in the current 3D detail panel; no complete bilingual glossary/explanation system. |
| Signup / login / logout | Needs testing | Better Auth integration and AuthGate UI exist; successful end-to-end account creation and sign-in are not confirmed. |
| Forgot / reset password | Needs testing | UI and server email callback exist; successful email delivery and reset flow are not confirmed. |
| User preferences API | Partial | Authenticated GET/PUT endpoint now has a private workspace settings UI; end-to-end persistence test remains pending. |
| Saved objects API | Partial | Authenticated GET/POST/DELETE endpoint now connects to the Live Tracking save action and private watchlist UI; cross-user and end-to-end tests remain pending. |
| Event alerts API | Partial | Private workspace can create/list/delete reminder preference records, including 24-hour lead time. Scheduler and actual email/push delivery are not implemented. |
| 24-hour advance notifications | Not started | UI and preference persistence support a 24-hour lead time; no event scheduler or tested delivery channel exists. |
| Private user-data isolation | Needs testing | Preview DB migration, RLS policies and user-scoped API transaction helper exist; cross-user access tests remain required. |
| Accessibility and mobile performance | Needs testing | Responsive CSS exists; no formal accessibility, low-end Android or WebGL fallback test evidence. |
| Scientific provenance and freshness | Partial | NASA panels link to source; a consistent provenance/freshness model across all astronomy records is not implemented. |


## Astronomy data contract implementation — 2026-12-18
- Added `lib/astronomy-contract.js` with a shared, backward-compatible response wrapper: `schemaVersion`, `provenance` (provider, endpoint, retrieval timestamp and attribution), and `measurementContext` (temporal basis, epoch, coordinate frame, units, uncertainty statement and limitations).
- Applied the contract to the JPL SBDB comet catalogue, CNEOS fireball records, NASA meteorite landings and JPL Horizons vectors through the consolidated `api/data.js` dispatcher.
- Applied the contract to NASA NeoWs and NASA Exoplanet Archive responses.
- Existing top-level fields such as `source`, `sourceUrl`, `fetchedAt`, `items`, and Horizons result fields remain available for current UI compatibility.
- This is a code implementation only. Live response shape, Vercel rewrite behavior and build status remain unverified until the queued Preview deployment completes.


## Planetary fact sheets — 2026-12-18
- Added `src/PlanetaryFacts.jsx` and `src/planetary-facts.css`; integrated them into the Object Explorer tab.
- Includes the eight planets plus the five IAU-recognized dwarf planets: Ceres, Pluto, Haumea, Makemake and Eris.
- Added search and Planet/Dwarf planet filters, selected-object fact panels, Tamil technical labels, and per-object NASA source links.
- Captures diameter, mass when sourced, surface gravity when sufficiently grounded, rotation/day, orbital period, mean distance from the Sun, known moons, atmosphere and interior notes.
- Explicitly labels approximate, unknown, evolving or shape-dependent values instead of fabricating precision. Haumea's diameter is marked as an approximate equatorial value; gas-giant moon counts are referred to current catalogues because they can change.
- Reference sources include NASA NSSDC Planetary Fact Sheet and NASA Science pages for dwarf planets and planet sizes. Values are rounded educational references, not a substitute for current mission ephemerides.
- Live deployment/build and Android UI validation remain pending.

## Deployment-limit remediation
- Vercel Hobby permits at most 12 Serverless Functions per deployment. The initial 14 API route files exceeded this limit.
- Consolidated comet, fireball, meteorite and JPL Horizons handlers into `api/data.js`; `vercel.json` rewrites preserve the original client-facing endpoint paths. Removed the four individual function files, reducing the API function count from 14 to 11.
- The next Preview build must confirm the rewrites, data-source responses and deployment function count. This is a code-level remediation until Preview passes.

## New implementation in this audit cycle
- Added `api/jpl/ephemeris.js` as a server-side JPL Horizons vectors adapter for selected major planets and Pluto, with a fixed heliocentric centre, Ecliptic J2000 frame, AU/AU-day units and bounded two-day window.
- Added `src/Ephemeris.jsx` and `src/ephemeris.css` to request and display the timestamped JPL output separately from the illustrative 3D animation.
- Added `api/space/comets.js` using JPL SBDB Query API and a Comets screen with catalogue orbital elements.
- Added `api/space/fireballs.js` using the CNEOS Fireball API and a fireball records screen.
- Added `api/space/meteorites.js` using NASA Open Data meteorite landings and a coordinate plot of records with coordinates.
- Added `src/SmallBodies.jsx` and `src/small-bodies.css`, integrated under Comets & Meteors navigation.
- Added `api/nasa/neo-feed.js`, a server-side NASA NeoWs feed proxy with a maximum seven-day query window, bounded output fields, cache headers and server-only API key handling (falls back to NASA DEMO_KEY).
- Added `src/LiveTracking.jsx` and `src/live-tracking.css`: in-app asteroid close-approach list, hazard-flag filter, key measurements, source links and authenticated watchlist save.
- Added Pluto, Eris, Haumea and Makemake to the existing illustrative Solar System object catalogue. Their displayed values remain labelled reference approximations, not live ephemerides.
- Added `src/Workspace.jsx` and `src/workspace.css`: saved-object list, reminder preference records and display preference editor connected to existing authenticated APIs.
- Added navigation entries for Live Tracking and My Workspace.

## Verified repository facts
- Frontend: React, Vite and Three.js.
- Serverless API routes exist for health, NASA APOD, exoplanets, NASA images, NASA DONKI, NeoWs, JPL SBDB comets, CNEOS fireballs and NASA meteorite landings.
- Better Auth UI/server setup and Neon PostgreSQL workspace endpoints exist.
- Main navigation includes Overview, Asteroid Tracker, Sky Calendar, Object Explorer, Live Tracking, Comets & Meteors, My Workspace and NASA Research.
- The current calendar uses recurring approximate dates.
- The current 3D scene explicitly labels itself illustrative and not live ephemerides.

## Highest-priority implementation backlog

### P0 — Establish reliable scientific data foundation
1. Create normalized astronomy data contracts for object identity, source, retrievedAt, epoch, coordinate frame, units and uncertainty. (The first NeoWs adapter is now implemented.)
2. Review provider terms and choose supported access methods for JPL Horizons, CNEOS, MPC and ESA NEOCC.
3. Add provider adapters with caching, validation, rate-limit handling and explicit stale/error states.
4. Keep illustrative mode separate from data-backed mode.

### P1 — Complete Solar System and small-body modules
1. Add missing dwarf planets and complete planet fact sheets.
2. Replace fabricated/illustrative object positions in data-backed mode with timestamped ephemerides.
3. Extend the new in-app NeoWs asteroid list with search, detail route, orbital elements and uncertainty visualization.
4. Build a real comet catalogue and orbit details.

### P2 — Global observation and event system
1. Replace recurring calendar placeholders with year-specific astronomical event records.
2. Add location selection and timezone-aware local/UTC display.
3. Implement visibility calculations and map.
4. Add meteor-shower stream records, fireball reports and confirmed meteorite recovery records.

### P3 — Personal workspace and alerts
1. Connect saved-object APIs to a watchlist UI.
2. Connect preferences APIs to settings UI.
3. Connect alerts API to saved-event UI. (Reminder preference UI is now implemented.)
4. Implement a scheduler and tested notification delivery before claiming 24-hour alerts.

### P4 — Release quality
1. Complete auth, email verification and password-reset end-to-end tests.
2. Add cross-user authorization tests and security review.
3. Test Android browsers, low-memory devices, accessibility and WebGL fallback.
4. Add source attribution, privacy and operational documentation.

## Release constraints
- Continue only on `feature/auth-foundation` for this authorized Preview work.
- Do not modify production database, production environment or production deployment.
- Do not merge or publish publicly without explicit owner approval.
- Do not describe partial prototypes or external links as completed live features.


## Compare Worlds module — 2026-12-18
- Added `src/PlanetComparison.jsx` and responsive styles in `src/planet-comparison.css`; integrated as a separate Compare Worlds navigation view.
- Supports planet-to-planet and dwarf-planet-to-dwarf-planet comparisons across diameter, mass (Earth-mass units), surface gravity, mean solar distance (AU), and orbital period (Earth days).
- Includes two selectable worlds, a side-by-side data table, per-metric relative bars, and English/Tamil parameter labels.
- Missing values remain unavailable rather than being fabricated. Makemake mass/gravity and Haumea gravity are intentionally omitted. Haumea and Makemake orbital periods are approximate conversions from rounded year values.
- Source references: JPL Planetary Physical Parameters and NASA NSSDC Planetary Fact Sheet. Gas-giant gravity is explicitly caveated as a reference atmospheric pressure-level measurement.
- Code is committed to `feature/auth-foundation`. Build, browser interaction, data audit and Preview deployment remain unverified.


## JPL Horizons-backed 3D planetary positions — 2026-12-18
- Added `src/LiveSolarSystem.jsx` and `src/live-solar-system.css`.
- Added a separate **Live 3D Positions** navigation view. It requests synchronized heliocentric vectors for Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, Neptune and Pluto through the existing server-side JPL Horizons adapter.
- Parses the first JPL vector epoch and refuses to mix records when the returned Julian dates differ.
- Renders actual JPL Cartesian positions in Ecliptic J2000, preserving the heliocentric AU coordinates in a selectable 3D scene and numeric vector table.
- Displays position (AU), velocity (AU/day), common epoch, reference frame and retrieval time. Planet mesh sizes are enlarged for legibility; position distances remain linearly scaled and the view is explicitly not a ground-observer sky-visibility calculation.
- Includes mobile-responsive layout, low-power WebGL settings, refresh control and a numeric-table fallback when WebGL is unavailable.
- Code is committed to `feature/auth-foundation`; Vercel Preview build, live nine-body query, Android interaction and scientific display checks remain pending. Production remains untouched.


## Local sky visibility and year-specific astronomy calendar — 2026-12-18
- Added `src/LiveSky.jsx` and `src/live-sky.css`, integrated as the **Local Sky** navigation view.
- The observer location can be supplied through browser geolocation permission or manually entered latitude/longitude/altitude. No location is written to the OrbitScope workspace database.
- Added a server-side JPL Horizons observer-table adapter in the existing shared `api/data.js` dispatcher. It validates observer coordinates and requests hourly topocentric apparent azimuth/altitude for the Sun, Moon and eight planets over the next 24 hours.
- JPL requests use the selected geodetic observing site, Ecliptic-independent local horizon coordinates, apparent/refraction mode, and explicit degree units. UI assessments distinguish geometric altitude from guaranteed naked-eye visibility; cloud, terrain, building, light-pollution and lunar-glare models are not included.
- Added `src/SkyCalendar.jsx` and `src/sky-calendar.css`, replacing the previous static recurring date list. Added a year-specific USNO data adapter for equinoxes, solstices, perihelion/aphelion, primary lunar phases and global solar-eclipse dates.
- Recurring meteor-shower activity/peak windows are still displayed as typical annual reference intervals; the UI explicitly does not present them as exact year-specific peak predictions.
- Added shared Vercel rewrites for `/api/sky` and `/api/sky-calendar` to avoid increasing the Serverless Function count.
- Added data-source provenance and updated the Data Sources screen to distinguish connected services from planned integrations.
- Build, live Preview API tests, Android browser geolocation permission flow, and location-specific observing validation remain pending. Production resources remain untouched.


### Preview verification addendum — 2026-12-18
- Preview deployment `dpl_Ewv6aC8tDW84RLN3sGgwgLLdjWQW` (commit `5ca26ac`) reached READY and built the local-sky/calendar interface successfully.
- `/api/sky-calendar?year=2027` returned HTTP 200 with year-specific USNO season events, primary lunar phases and global solar-eclipse dates.
- `/api/sky` returned HTTP 200 with 25 hourly topocentric rows for test observer coordinates for individual Sun/Jupiter requests; the full nine-body set also returned 25 rows per body when requested in batches of three.
- Nine simultaneous Horizons requests caused intermittent upstream HTTP 502 responses. The current branch implementation limits the client to three concurrent body queries; the batched nine-body test passed.
- Latest source refinements are committed on `feature/auth-foundation` after the READY deployment. Vercel rejected a new deployment API request with `api-deployments-free-per-day` (retry after 24 hours); no CLI deployment fallback was available in the connected environment. Therefore, the latest concurrency and event-label refinements are committed but not yet deployed to Preview.
- No production deployment, production schema change, or persistent location storage was performed.


## Interactive 3D Small Bodies Explorer
- Added `src/SmallBodies3D.jsx` and `src/small-bodies-3d.css`, integrated as the `3D Small Bodies` navigation view.
- Three.js scene supports pointer drag rotation, wheel zoom, zoom controls, reset view and pause/resume animation.
- Asteroid mode includes a schematic main-belt particle field and selectable Ceres, Vesta, Eros, Bennu and Apophis reference cards.
- Comet mode reads the existing JPL SBDB comet catalogue endpoint and renders a simplified elliptical orbit, nucleus and tail.
- Meteor-shower mode includes Perseids, Geminids, Leonids, Quadrantids, Eta Aquariids, Orionids and Lyrids with parent-body and radiant references.
- Meteoroid mode shows an educational particle-stream simulation and explains meteoroid / meteor / meteorite terminology.
- Scientific limitations: 3D paths, particle positions and motion are illustrative, not live propagated ephemerides or a forecast of observed meteor rates. Catalogue elements are not instantaneous positions; unknown physical values remain unavailable.
- Deployment status: source committed to `feature/auth-foundation`; Vercel Preview deployment attempt was blocked by the team's `api-deployments-free-per-day` limit. Production remains untouched.


### Live small-body ephemeris integration
- Added `resource=smallbody-vectors` to the existing shared `api/data.js` dispatcher, preserving the Vercel serverless function count.
- The endpoint accepts a numeric JPL SPK ID only and requests hourly heliocentric Cartesian vectors for a bounded 24-hour interval from JPL Horizons (Ecliptic J2000, AU and AU/day).
- Asteroid selection maps to JPL SPK IDs for Ceres, Vesta, Eros, Bennu and Apophis. Comet selection uses the SPK ID returned by the JPL SBDB catalogue.
- The 3D scene plots the fetched hourly trajectory and animates the selected body through the returned samples. The detail panel shows the first returned epoch, position and velocity.
- If Horizons is unavailable or cannot resolve an SPK ID, the UI reports the live-data error and retains its clearly-labelled illustrative orbit fallback.
- Meteor-shower / meteoroid particle motion is an educational atmospheric-entry simulation; it is not individual particle tracking or a visibility forecast.
- Verification: source integration and GitHub branch commit checked. A new build run and Preview deployment remain pending; Vercel previously rejected deployments due to the team's daily API deployment quota. Production remains untouched.


### Automated validation and conic-orbit handling
- Added `lib/horizons-vectors.js` with a shared numeric SPK-ID validator and CSV-format JPL Horizons state-vector parser.
- Added four Node.js built-in unit tests covering accepted/rejected SPK IDs, parsed position/velocity fields, and malformed/missing ephemeris blocks.
- Updated GitHub Actions to run `pnpm test` before `pnpm run build`.
- Added open hyperbolic conic rendering for comet solutions with eccentricity >= 1 and a valid perihelion distance; elliptical comet solutions remain closed paths. This avoids drawing a false closed ellipse for hyperbolic objects.
- Latest successful CI run: GitHub Actions run #251; all four unit tests and the Vite build passed on commit `c653b3f` after the hyperbolic-orbit refinements.
- JPL vector parsing uses `CSV_FORMAT=YES`, `VEC_TABLE=2`, Ecliptic J2000, heliocentric centre 500@10, AU and AU/day. See the official JPL Horizons API reference.


## Impact Location & Recovery Tracker — 2026-12-18
- Added `src/RecoveryTracker.jsx` and responsive `src/recovery-tracker.css`, integrated as a dedicated Impact & Recovery navigation view.
- Reads browser GPS only after an explicit user action; supports manual latitude/longitude fallback. Observer coordinates remain in component state and are not persisted to the OrbitScope database.
- Loads CNEOS fireball reports and the historical NASA Open Data / Meteoritical Society meteorite recovery catalogue through existing server routes.
- Calculates great-circle distance from the observer to historical recovery coordinates and reported fireball event coordinates; supports radius filtering, Google Maps links, satellite basemap links and driving directions.
- Scientific guardrail: CNEOS fireball coordinates refer to the reported peak-brightness atmospheric event, not a confirmed ground-impact point. Historical recovery records do not prove the specimen remains at the site. Meteor-shower radiant information is not represented as a ground-fall location.
- Google satellite imagery is external and not guaranteed current; it cannot verify whether a small meteorite is present or has been removed.
- No public user-submitted recovery claims, location sharing, automatic reverse geocoding, or specimen-collection authorization is implemented. Any Indian meteorite find should be reported to the Geological Survey of India and handled under applicable permissions.
- Preview build and Android GPS/browser validation remain pending; production remains untouched.


## Discovery Lab foundation — 2026-12-18

- Added `database/migrations/002_discovery_lab.sql` with private, owner-scoped tables for observing sessions, candidates, astrometric observations, image metadata, catalogue matches and review history.
- All six tables have forced Row-Level Security and owner policies using the existing transaction-local `app.user_id` identity.
- Added `api/discovery.js` as one authenticated API route for listing a user's private records and creating candidates, observing sessions and measurements. Candidate ownership is checked before observation insertion; RA/Dec and geographic values are range-validated.
- Added `src/DiscoveryLab.jsx` and responsive `src/discovery-lab.css`; integrated a Discovery Lab tab into the existing application navigation.
- Initial interface supports candidate categories (asteroid, comet, meteor event), controlled review statuses, manual RA/Dec observations, positional uncertainty, magnitude, source references and a private evidence journal.
- This is a private research-record foundation only. It does not yet upload or persist image bytes, perform plate solving, detect moving objects, query MPC automatically, fit orbits, triangulate meteor trajectories, or submit observations to MPC.
- The migration is additive and is intended for the dedicated OrbitScope Preview database branch only. Production is not modified.
- CI/build, Preview API checks, migration execution and authenticated end-to-end tests must pass before describing the feature as operational.

### Discovery Lab scientific guardrails
- A candidate record is not a discovery designation.
- RA/Dec are celestial coordinates; they are not latitude/longitude.
- Each observation needs a UTC timestamp, reference frame/epoch, measurement method and uncertainty before it can be treated as validated astrometry.
- A single station's meteor observation cannot determine a reliable 3D atmospheric trajectory. Multi-station calibration and triangulation are required.
- A possible meteorite fall area must be expressed with uncertainty, not as an exact recovery pin.


- Follow-up implementation added an observing-session form and private review-history action. The review UI cannot assign MPC-processed or officially-designated states.
- Added `docs/DISCOVERY_LAB_WORKFLOW.md` documenting observation contracts, candidate-state guardrails, asteroid/comet processing, meteor triangulation, security and remaining implementation phases.
- Latest code is committed on `feature/auth-foundation`. Vercel currently has no Preview deployment record for the latest commit; the repository's Vercel status check reports a build-rate-limit/upgrade URL. Do not treat the latest source as deployed.
- The successful GitHub Actions build was for the earlier foundation commit before the final session/review UI refinements. The latest refinements still need a fresh CI run and Preview smoke test.


- Added the additive `003_discovery_astrometry_frame.sql` migration and applied it to the same Preview branch. Observation records now include a controlled coordinate-frame field and optional equinox/epoch label.
- Observation records can now be associated with an observing session owned by the same authenticated user. API validation rejects cross-user session references.
- The local date/time input defaults were corrected to display device-local time before converting submitted values to UTC.


## Discovery Lab image-processing stage — 2026-12-18

- Created private Neon Object Storage bucket `orbitscope-discovery-private` on OrbitScope Preview branch `preview/feature/auth-foundation`; production storage was not touched.
- Created a branch-scoped storage credential with read/write scope and expiry 2027-03-18. Its values were added as encrypted Vercel Preview-only environment variables, restricted to `feature/auth-foundation`. No storage secrets are included in source code.
- Added the S3 client helpers using the branch's Neon endpoint and credentials. Browser upload uses 10-minute signed PUT URLs and a restricted CORS allowlist for the stable Preview origin, current Vercel deployment origin and local development.
- Added migration `004_discovery_image_ingestion.sql` and applied it only to the Preview database. It extends image metadata with upload status, format, FITS validation, header summary and plate-solving job fields.
- Added authenticated upload-intent, upload-confirmation and short-lived download URL actions. Object keys are server-generated and scoped to the authenticated user's hashed prefix.
- FITS validation checks the primary header, END card, BITPIX, NAXIS, dimensions, 2880-byte header/data blocks and declared image-data length. PNG/JPEG/WebP uploads are checked against their file signatures. Maximum file size is 100 MB.
- Added browser-side SHA-256 calculation, recorded as client-computed metadata (not independently re-hashed by the server).
- Added Astrometry.net server-side submission and polling integration. Images are submitted with `publicly_visible: "n"`; the image is still transmitted to that external service for processing. `ASTROMETRY_NET_API_KEY` is not yet configured, so plate-solving is not active until the user adds it as an encrypted Preview-only Vercel variable.
- Added three-frame registered-raster screening for bright moving point sources and a save-as-provisional-candidate action. It does not calculate RA/Dec or an orbit and is not an official detection.
- Added unit tests for FITS header validation, raster signatures, format detection, linear moving-source tracks and observation timestamp ordering.
- Production database, storage and environment variables were not modified.
- Latest source requires a fresh GitHub Actions run and a new Vercel Preview deployment. Do not describe it as deployed until both are verified.


- Added short-lived authenticated download URLs for validated evidence. Stored S3 ETags are checked before download and plate-solving to detect post-validation object replacement.
- Mobile raster screening downsamples images to a maximum 2048-pixel side to bound Android memory use. Reported positions remain resampled pixel coordinates.
- Added an explicit note that the compact point-source screen does not automatically detect diffuse comet coma/tail morphology.


- Optimized Astrometry.net submission to send a 15-minute signed GET URL for the private image rather than proxying the full binary through a Vercel function. The signed URL is passed only to Astrometry.net's URL-upload API; object-storage credentials remain server-side.


- Changed browser evidence transfer from signed PUT to signed POST policy. The policy binds the content type and caps the uploaded object length at the declared file size, preventing a client from using an upload URL to exceed the 100 MB application limit.
