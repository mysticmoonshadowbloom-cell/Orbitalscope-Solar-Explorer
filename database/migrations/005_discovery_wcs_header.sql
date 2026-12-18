-- Store the full Astrometry.net FITS WCS header for reproducible pixel-to-sky conversion.
-- Apply only to OrbitScope PREVIEW branch.
begin;
alter table discovery_images
  add column if not exists wcs_header jsonb not null default '{}'::jsonb,
  add column if not exists wcs_downloaded_at timestamptz;
commit;
