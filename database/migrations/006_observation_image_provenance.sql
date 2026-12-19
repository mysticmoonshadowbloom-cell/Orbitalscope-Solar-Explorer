-- Preserve one-to-many provenance from a FITS evidence image to measured source observations.
-- Apply only to the dedicated OrbitScope PREVIEW branch.
begin;
alter table discovery_observations
  add column if not exists image_id uuid
  references discovery_images(id) on delete set null;
create index if not exists discovery_observations_image_idx
  on discovery_observations(user_id, image_id, observed_at desc)
  where image_id is not null;
commit;
