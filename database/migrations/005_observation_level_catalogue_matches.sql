-- Link each catalogue comparison to the measured exposure position that triggered it.
-- Apply only to the dedicated OrbitScope PREVIEW branch.
begin;
alter table discovery_matches
  add column if not exists observation_id uuid
  references discovery_observations(id) on delete cascade;
create index if not exists discovery_matches_observation_idx
  on discovery_matches(user_id, observation_id, queried_at desc)
  where observation_id is not null;
commit;
