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
- Private evidence image uploads with short-lived signed URLs, server-side format validation and integrity metadata.
- FITS primary-header and declared pixel-data length validation; PNG/JPEG/WebP signature validation.
- Astrometry.net plate-solving submission and status retrieval, with field-centre calibration kept separate from target astrometry.
- Preliminary three-frame registered raster motion screening in the browser.
- NASA/JPL SB Identification API field-of-view searches for known asteroids and comets, with possible/no-match records persisted privately.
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

- Bias/dark/flat calibration and robust scientific image reduction.
- Bias/dark/flat calibration, robust PSF fitting and calibrated astrometric centroiding.
- Full multi-epoch target association with WCS/reference-catalogue systematic uncertainties, observer/timing corrections and independent residual validation. Current per-observation JPL matching is a screening stage.
- Automated comet coma/tail morphology classifier.
- Numerical Keplerian orbit determination, covariance propagation and independent orbit validation.
- Meteor video processing, camera calibration and multi-station triangulation.
- Meteorite dark-flight modelling.
- Automated ADES validation/submission.
- Independent scientific review and official designation workflows.

These are subsequent engineering and research phases. The current release is a private research-record foundation, not an automated discovery instrument.


## Image ingestion and evidence integrity — first implementation

- Evidence files are uploaded directly from the browser to a private Neon Object Storage bucket that belongs to the OrbitScope Preview branch.
- Object keys are generated by the server under a user-specific prefix; the client never chooses an object key or sees storage credentials.
- Uploads use short-lived signed POST policies with a content-length-range condition capped at the declared file size. The authenticated API creates a pending metadata row before returning the signed URL.
- The authenticated confirmation step checks object size and content type, reads the file signature, and marks the record validated only after format checks pass.
- FITS validation checks the primary header, SIMPLE, END, BITPIX, NAXIS, axis lengths, header block alignment and whether the declared pixel data fits the stored object size. The current validator accepts two-dimensional image planes and supports BITPIX 8, 16, 32, 64, -32 and -64.
- Raster validation checks PNG, JPEG and WebP file signatures. It does not yet decode all raster metadata server-side.
- Supported upload limit in this release is 100 MB per file. Large-image resumable multipart uploads are not implemented.
- The SHA-256 value is calculated by the browser and stored as client-computed metadata; it is not yet recomputed server-side.

## Plate-solving integration

- The server-side adapter uses the Astrometry.net API login, temporary signed-URL submission, submission polling, job polling and calibration result endpoints. The Vercel API does not proxy the image bytes; Astrometry.net fetches the short-lived URL from private Preview storage.
- Submission settings request `publicly_visible: "n"`. The image still leaves OrbitScope private storage and is sent to Astrometry.net for processing when a user starts a solve.
- The API key is read only from `ASTROMETRY_NET_API_KEY`; it is never sent to the browser.
- The key is not yet configured in Vercel Preview. Until it is added as an encrypted Preview-only variable, the UI correctly reports that plate solving is unavailable.
- A successful calibration result records the field-centre RA/Dec, pixel scale, orientation, parity and field radius. Field-centre coordinates are not the candidate object's coordinates and are never inserted as a target observation automatically.

## Preliminary moving-source screen

- The browser can inspect three sequential PNG/JPEG/WebP frames, provided the user confirms they are calibrated and registered to the same pixel grid.
- A local centroid heuristic identifies bright point sources and tracks approximately linear displacement over three frames.
- Results are pixel coordinates and pixels/second only. The user can save a track as a provisional asteroid or comet candidate.
- It is a screening aid only. Cosmic rays, hot pixels, satellites, aircraft, noise and registration errors can create false positives.
- It does not read FITS pixel arrays, solve WCS, convert pixel tracks to RA/Dec, calculate an orbit, or identify an object. Those remain later phases.

## Remaining scientific processing

- Calibration frames and bias/dark/flat reduction.
- Robust PSF fitting, blended-source deconvolution, detector distortion and full uncertainty propagation.
- Multi-frame image registration and track linking across separate exposures.
- Per-track MPC/JPL uncertainty-aware cross-match and follow-up ephemeris (the current JPL integration is a field-of-view search, not per-track association).
- Orbit fitting and covariance propagation.
- Dedicated all-sky meteor video processing and multi-station trajectory reconstruction.
- ADES schema validation and official MPC submission workflow.


- The evidence validator records the storage ETag and checks it again before private download and plate-solving, so an object overwritten after validation is rejected for those operations.
- The mobile screening panel downsamples each raster frame to a maximum 2048-pixel side before analysis; reported coordinates are on that resampled pixel grid.
- The raster screen is optimized for compact bright point-source tracks. It does not automatically classify diffuse comet comae or tails.

## Known-object catalogue identification — JPL SB Ident

- After a successful Astrometry.net plate solution, an authenticated user can query NASA/JPL's Small-Body Identification API for known asteroids and comets predicted inside the image field.
- The query uses the plate-solved field centre, field radius, UTC capture timestamp and the actual observing-site geodetic latitude, longitude and elevation. The site must be the exposure site, not the user's current phone location unless they are the same.
- Separate asteroid and comet searches use the JPL two-pass mode and suppress the preliminary first-pass output.
- The service's predicted catalogue objects are stored in `discovery_matches` as `possible_match` records. A zero-result search is stored as `no_match`.
- A possible field match is not automatically associated with a particular detected pixel track. The field centre is not the target's measured position. A trained reviewer must compare individual target astrometry, uncertainties, exposure times and predicted motion.
- No match does not establish a new discovery: the service has magnitude limits, ephemeris uncertainty, catalogue coverage and field-geometry constraints. Independent follow-up and MPC review remain necessary.
- The integration uses the official JPL SB Identification API: https://ssd-api.jpl.nasa.gov/doc/sb_ident.html



## FITS target astrometry — first measured-source implementation

- The successful Astrometry.net job ID is used to retrieve its `wcs_file/{jobId}` FITS header. The API validates that the header has celestial RA/Dec TAN or TAN-SIP projection terms and a nonsingular pixel-scale matrix, then stores the header privately in `discovery_images.wcs_header`.
- FITS source processing runs in the authenticated user's browser. It downloads the private image through a short-lived signed URL, supports uncompressed two-dimensional primary image planes with BITPIX 8, 16, 32, -32 and -64, and applies BSCALE/BZERO.
- A bounded local-maximum and flux-weighted centroid detector ranks up to 250 compact sources and renders a contrast-stretched preview with numbered centroid overlays for manual target selection. The TAN/TAN-SIP WCS transformation maps zero-based image pixel centres to RA/Dec; unsupported projections are rejected.
- The user must visually identify the candidate source before saving its coordinates as an observation. Field-centre coordinates are never substituted for source coordinates.
- Multiple manually confirmed source positions saved to the same candidate can be compared chronologically using spherical angular separation, RA-wrap-safe position angle and apparent angular rate. This is a preliminary track summary only; it does not fit an orbit, predict future positions or confirm object identity.
- FITS-derived observations require the user to associate the actual observing session before saving; that session supplies the geodetic observer location for topocentric JPL prediction. Each measured source observation also stores an explicit foreign-key link to its source FITS image, allowing multiple candidate detections to retain provenance from one exposure.
- Individual ICRS observations can be queried against the NASA/JPL SB Identification API at their recorded UTC observation time (rounded to the nearest whole second for the JPL request; the rounding offset is retained). High-fidelity two-pass asteroid and comet predictions are compared with the measured RA/Dec using spherical angular separation. Results are linked to the individual observation, not just the candidate.
- Screening uses a provisional tolerance of max(5 arcsec, 3 × centroid-only uncertainty), capped at 60 arcsec (10 arcsec if uncertainty is absent). Results inside this tolerance are labelled `possible_match`; other nearby predictions remain `unreviewed`. Nothing is automatically confirmed. This is not a complete astrometric uncertainty budget.
- With at least three time-separated positions, the interface displays a weighted linear gnomonic tangent-plane apparent-motion fit and residual RMS as orbit-fitting preparation. It is not a Keplerian orbit fit and does not model parallax, light time, observer motion, acceleration or perturbations.
- The candidate summary can surface the same predicted JPL designation appearing within the provisional match window in two or more separately timestamped exposures. This repeated association remains a review clue only; the service does not automatically identify or confirm the moving object.
- The reported centroid uncertainty is a signal-to-noise/FWHM approximation only. It excludes WCS fit residuals, catalogue errors, atmospheric refraction, optical distortion, timing error, trailing, blending and other systematics. It must not be treated as final MPC-grade astrometric uncertainty.
- Browser processing is limited to 50 MB and 8 megapixels per image for this mobile workflow. Compressed FITS, FITS cubes, 64-bit integer primary images and non-TAN projections are not supported by this stage.
- The Discovery Lab can export observations with RA/Dec as an ADES PSV review draft. It does not validate the MPC submission schema, supply an observatory code or reference catalogue, or submit anything to the MPC.

