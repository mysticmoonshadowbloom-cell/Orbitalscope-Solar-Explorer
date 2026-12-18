# OrbitScope Discovery Lab — Scientific Workflow

## Purpose

Discovery Lab is a private, evidence-preserving workspace for research candidates in three separate programmes:

1. Asteroid candidates — repeated star-field images and astrometric measurements.
2. Comet candidates — repeated wide-field observations, morphology and astrometry.
3. Meteor events — timed atmospheric observations; 3D trajectory reconstruction requires calibrated observations from multiple stations.

A candidate record is not an official discovery. Only the relevant scientific authority can process observations and assign official designations.

## Current implementation

- Authenticated private API at `/api/discovery`.
- Candidate registration for asteroid, comet and meteor-event categories.
- Observing-session records, including site coordinates, elevation, instrument, camera and UTC start time.
- Observation records with RA/Dec in degrees, positional uncertainty in arcseconds, magnitude, photometric band, coordinate frame, equinox, method, source reference and optional observing-session association.
- Candidate review history for more data, false positive, known-object match or preparation for external review.
- Private evidence metadata table for future image-file integration.
- Six database tables protected by forced owner-scoped RLS.
- React Discovery Lab tab with mobile-responsive candidate, session, measurement and review forms.

## Observation data contract

Each observation should preserve:

- `observed_at`: UTC timestamp with timezone.
- `ra_deg`: right ascension in degrees, range [0, 360).
- `dec_deg`: declination in degrees, range [-90, 90].
- `positional_uncertainty_arcsec`: non-negative uncertainty; do not invent if unknown.
- `measurement_method`: manual, plate-solved, survey catalogue or collaborator.
- `source_reference`: stable source/image/dataset reference.
- `photometric_band` and `magnitude`: only when measured or supplied by the source.
- Coordinate frame and equinox: the form records ICRS, FK5, apparent or unspecified plus an equinox/epoch label. Unspecified is allowed when the source does not provide this information; such measurements must not be treated as precision astrometry until the frame is established.

RA/Dec are celestial coordinates, not latitude/longitude. Site latitude/longitude belong to the observing session.

## Candidate review states

- Detected — candidate entered into the private journal.
- Awaiting review — an observation has been recorded.
- False positive — review found an artefact or non-target.
- Known object — matched to an existing catalogue object.
- Follow-up required — more observations are required.
- Unmatched candidate — no known-object match has been established; external review may be prepared.
- Astrometry validated, submitted to MPC, MPC processed and officially designated are controlled scientific milestones. The UI does not allow a user to self-assign official MPC processing or designation.

## Asteroid and comet scientific pipeline

1. Plan field and observing cadence using ephemerides, altitude, Moon and weather constraints.
2. Acquire repeated time-stamped exposures; preserve original FITS files and calibration frames.
3. Calibrate bias, dark and flat frames.
4. Plate-solve against a documented astrometric reference catalogue.
5. Detect moving sources or cometary morphology across sequential frames.
6. Measure astrometric positions and uncertainties.
7. Cross-match with MPC/JPL catalogues and predicted ephemerides.
8. Obtain follow-up observations, preferably from independent nights or stations.
9. Fit an orbit only when the observation arc and quality are sufficient.
10. Prepare ADES-format observations for external review and MPC submission.

## Meteor event pipeline

1. Operate a time-synchronised wide-field/low-light camera.
2. Detect a luminous atmospheric trail and preserve original video frames.
3. Calibrate camera orientation and field of view.
4. Match the same event across at least two geographically separated stations.
5. Triangulate atmospheric trajectory and estimate velocity with uncertainty.
6. Model deceleration, fragmentation and dark flight only when evidence supports it.
7. Report a possible strewn field as an uncertainty region, never as an unsupported exact landing point.
8. Record recovery claims separately from verified meteorite identifications.

## Security and data handling

- All discovery tables are owner-scoped and use forced PostgreSQL RLS.
- API writes derive the owner from the authenticated Better Auth session, never from a client-supplied user ID.
- Original images should be stored in private object storage in a future phase; database rows should retain checksums, capture metadata and storage keys.
- Public sharing must be an explicit later feature with a separate review and redaction workflow.

## Not yet implemented

- Binary image/video upload and private object-storage integration.
- FITS validation and calibration.
- Astrometry.net-compatible plate solving.
- Automated moving-object detection and comet morphology classifier.
- Automated MPC/JPL cross-match with uncertainty-aware matching.
- Orbit fitting and covariance/uncertainty propagation.
- Meteor video processing, camera calibration and multi-station triangulation.
- Meteorite dark-flight modelling.
- Automated ADES validation/submission.
- Independent scientific review and official designation workflows.

These are subsequent engineering and research phases. The current release is a private research-record foundation, not an automated discovery instrument.
