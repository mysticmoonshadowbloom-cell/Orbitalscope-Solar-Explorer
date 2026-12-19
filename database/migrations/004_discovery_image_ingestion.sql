-- Private image ingestion and astrometry job metadata for Discovery Lab.
-- Apply only to the dedicated OrbitScope PREVIEW branch.
begin;
alter table discovery_images
  add column if not exists storage_bucket text,
  add column if not exists upload_status text not null default 'pending'
    check (upload_status in ('pending','uploaded','validated','failed')),
  add column if not exists image_format text
    check (image_format is null or image_format in ('fits','png','jpeg','webp')),
  add column if not exists fits_valid boolean,
  add column if not exists fits_header jsonb not null default '{}'::jsonb,
  add column if not exists plate_solve_status text not null default 'not_requested'
    check (plate_solve_status in ('not_requested','queued','solving','solved','failed','unavailable')),
  add column if not exists plate_solve_submission_id text,
  add column if not exists plate_solve_job_id text,
  add column if not exists plate_solve_result jsonb not null default '{}'::jsonb;
create index if not exists discovery_images_user_created_idx on discovery_images(user_id, created_at desc);
create index if not exists discovery_images_solve_status_idx on discovery_images(user_id, plate_solve_status);
commit;
