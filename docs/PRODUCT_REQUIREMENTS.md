# OrbitScope Solar Explorer — Product Requirements Document

**Version:** 1.0  
**Date:** 2026-12-18  
**Product:** OrbitScope Solar Explorer  
**Platform:** Android-first responsive web application  
**Release policy:** Private Preview during development; production release requires explicit owner approval.

## 1. Product vision

Build a scientifically grounded astronomy platform for interactive Solar System exploration, small-body tracking, observing-event planning and location-aware sky visibility. The product must distinguish measured observations, computed ephemerides, forecasts, estimates and illustrative graphics.

## 2. Core product modules

### 2.1 Interactive 3D Solar System
- Include the Sun, eight planets and dwarf planets (Pluto, Ceres, Eris, Haumea and Makemake; extend the catalogue as verified).
- Provide touch-friendly rotate, pan, zoom, select, reset, pause and simulation-speed controls.
- Show orbital paths and selectable planet/object detail panels.
- Display physical and orbital facts: diameter, mass, gravity, temperature, distance from Sun, orbital period, rotation period, moons, atmosphere and composition where authoritative values exist.
- Support a clearly labelled educational/illustrative mode and a separate data-backed mode.
- In data-backed mode, show epoch, coordinate frame, units, source, retrieval timestamp and uncertainty. Never label illustrative coordinates as live.

### 2.2 Asteroid and Near-Earth Object Tracker
- Discover and filter near-Earth asteroids, potentially hazardous asteroids, close-approach objects and newly updated objects.
- Display official designation, discovery date, estimated diameter, classification, orbital elements, Earth closest-approach date/distance, relative velocity, uncertainty and source.
- Provide searchable object details, orbit visualization, Earth-relative trajectory, close-approach timeline, comparison and personal watchlist.
- Clearly distinguish close approach from impact probability or hazard assessment.
- Respect each provider's API terms and rate limits; do not embed a source in a prohibited way.

### 2.3 Comet Tracker
- Catalogue periodic, long-period, active and newly discovered comets.
- Display designation, discovery, orbital period, perihelion date/distance, current position, brightness estimate, visibility and orbit.
- Identify parent bodies and dynamical class only where supported by source data.

### 2.4 Meteoroid and Meteor Shower Tracker
- Catalogue meteoroid streams and annual showers, including Quadrantids, Lyrids, Eta Aquariids, Perseids, Orionids, Leonids, Geminids and Ursids.
- Display peak window, radiant, ZHR with caveats, parent body where known, best viewing conditions and moonlight interference.
- Distinguish meteoroid (space particle), meteor (atmospheric phenomenon) and meteorite (material recovered on the ground).

### 2.5 Fireball and Meteorite Map
- Provide a global map of sourced fireball reports and confirmed meteorite recovery locations.
- Show event/recovery date, coordinates, source, confidence/uncertainty, meteorite name/classification and mass when available.
- Visually distinguish eyewitness reports, instrument-derived fireball records and confirmed meteorite recoveries.
- Never map a meteor-shower radiant as a ground-impact or meteorite recovery point.

### 2.6 Worldwide Sky Visibility
- Allow manual location selection and optional explicit device-location permission.
- Show event visibility by selected location and local time.
- Calculate or source altitude/azimuth, rise/set, darkness/twilight, observation windows and relevant moon conditions.
- Include planet visibility, meteor showers, eclipses, conjunctions and comets when source data supports it.
- Provide local timezone and UTC together. Weather information is optional and must be labelled with its source and update time.

### 2.7 Astronomy Calendar
- Provide month and year navigation, event-category filters and event details.
- Include meteor showers, eclipses, moon phases, conjunctions, oppositions, equinoxes/solstices, comet events and asteroid close approaches.
- Generate year-specific event instants and local-time conversions from reliable ephemerides.
- Label predicted, approximate and confirmed events distinctly; do not use recurring date placeholders as exact annual predictions.
- Allow users to save events and create reminders.

### 2.8 Scientific measurements and orbital data
- Support km, AU, km/s and light-years where appropriate, with unit conversion.
- Show Earth/Sun distance, relative velocity, orbital period, semi-major axis, eccentricity, inclination, perihelion and aphelion.
- Include data epoch, coordinate frame, source, retrieval timestamp, units and uncertainty.
- Preserve missing values as unknown; do not fabricate measurements.

### 2.9 Alerts and notifications
- Support opt-in alerts for predictable events and user-selected tracked objects.
- Allow event categories, location, lead time, enable/disable and notification history preferences.
- Default event reminder target: approximately 24 hours before the event, where the event is predictable and the delivery channel supports it.
- Do not promise advance alerts for sudden/unpredictable fireballs or unverified events.
- Delivery channels (in-app, email, browser push) must be individually tested and clearly disclosed.

### 2.10 NASA and scientific data integrations
Evaluate and integrate authoritative sources according to their terms:
- NASA Open APIs and NASA DONKI.
- NASA/JPL Horizons.
- JPL Small-Body Database and CNEOS Close-Approach Data.
- NASA CNEOS fireball data.
- Minor Planet Center (MPC).
- ESA Near-Earth Object Coordination Centre (ESA NEOCC).
- International Meteor Organization (IMO).
- Verified meteorite databases and scientific institutions.
- NASA Image and Video Library and NASA APOD for research media.

Every displayed record must retain source attribution and retrieval time. Provider policies, rate limits and licensing/reuse requirements must be respected. Server-side secrets must never be exposed to browser code.

### 2.11 Language and learning
- English interface and Tamil scientific explanations.
- Show English technical terms alongside Tamil equivalents.
- Provide accessible explanations without altering scientific meaning.
- Initial terminology examples: Orbit — சுற்றுப்பாதை; Asteroid — சிறுகோள்; Comet — வால்நட்சத்திரம்; Meteor — எரிகல்; Meteoroid — விண்கல் துகள்; Rotation — சுழற்சி; Revolution — சுற்றுப்பாதை இயக்கம்.

### 2.12 Account and private workspace
- Create account, sign in, sign out, forgot password, reset password and show/hide password.
- Secure server-side sessions, rate limiting, email verification/reset delivery and owner-isolated data access.
- Personal watchlists, saved objects, saved events, alert preferences, units and timezone.
- Private by default during development; public launch only after explicit approval.

### 2.13 Mobile-first experience
- Optimize for Android phone browsers and touch input.
- Responsive layout, readable data tables, accessible controls, efficient loading and graceful network-error states.
- Reduce 3D rendering cost on mobile; provide a non-3D fallback if WebGL is unavailable.
- Do not require desktop-only workflows for normal users.

## 3. Main navigation

1. Home / Overview
2. 3D Solar System
3. Asteroid Tracker
4. Comet Tracker
5. Meteor & Meteor Shower
6. Fireball Map
7. Meteorite Map
8. Sky Visibility Map
9. Astronomy Calendar
10. Space Weather
11. NASA Research
12. My Watchlist
13. Alerts
14. My Account
15. Settings

## 4. Scientific classification requirements

The initial planning notes mention labels “24+”, “16+” and “23+”, but their meanings are not yet defined. They must not be implemented as scientific filters until the owner supplies the intended definitions and a domain-reviewed mapping. Separately model:
- Asteroid composition/spectral taxonomy.
- Asteroid orbital families and dynamical groups.
- Comet dynamical classes and parent bodies.
- Meteoroid streams and parent bodies.

Do not conflate composition with orbital family.

## 5. Data and security requirements
- Source, retrieval time, object identifier, units, epoch, coordinate frame and uncertainty must travel with records.
- Validate and normalize provider responses at the server boundary.
- Cache according to source policy; expose freshness and stale-data state.
- Handle provider outage, rate limit and partial records without inventing data.
- Enforce authentication and user-specific authorization on saved data.
- Keep API keys server-side; apply RLS and least privilege.
- Maintain separate resources for OrbitScope, LoreAtlas and Science Explorer 3D.

## 6. Acceptance criteria
A module is not complete because a page or button exists. It is complete only when:
1. User interactions work on Android.
2. Backend/source integration works where live data is required.
3. Source attribution and data freshness are visible.
4. Scientific values, units, epochs and uncertainty are represented correctly.
5. Loading, empty, stale and error states are handled.
6. User data is properly isolated.
7. Relevant automated and manual tests pass.
8. Documentation identifies limitations and provider terms.

## 7. Delivery phases
- **Phase 1 — Foundation:** auth, private workspace, navigation, database, responsive shell.
- **Phase 2 — Solar System:** 3D scene, planet facts, controls, ephemeris-backed positions.
- **Phase 3 — Small bodies:** asteroid/NEO and comet data, details, orbit and close-approach views.
- **Phase 4 — Meteors:** shower catalogue, fireball map and confirmed meteorite recovery map.
- **Phase 5 — Global observing:** location-aware visibility and year-specific calendar.
- **Phase 6 — Alerts and learning:** opt-in reminders, watchlists, Tamil/English explanations.
- **Phase 7 — Validation:** science review, Android testing, accessibility, security, performance and release approval.

## 8. Release gates
Production deployment, production database migrations, public visibility and external notification activation require explicit owner approval. Preview work must remain isolated from production.
