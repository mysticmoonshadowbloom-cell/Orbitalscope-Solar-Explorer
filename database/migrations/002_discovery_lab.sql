-- OrbitScope Discovery Lab: private observation and candidate records.
-- Apply only to the dedicated OrbitScope PREVIEW branch.
begin;

create table if not exists discovery_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  session_name text not null,
  site_name text,
  latitude double precision check (latitude is null or latitude between -90 and 90),
  longitude double precision check (longitude is null or longitude between -180 and 180),
  elevation_m double precision,
  instrument text,
  camera text,
  started_at timestamptz not null,
  ended_at timestamptz,
  conditions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  check (ended_at is null or ended_at >= started_at)
);

create table if not exists discovery_candidates (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  candidate_type text not null check (candidate_type in ('asteroid','comet','meteor_event')),
  provisional_name text not null,
  status text not null default 'detected' check (status in (
    'detected','awaiting_review','false_positive','known_object',
    'unmatched_candidate','follow_up_required','astrometry_validated',
    'submitted_to_mpc','mpc_processed','officially_designated'
  )),
  source text not null default 'manual',
  external_designation text,
  first_detected_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists discovery_observations (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  candidate_id uuid not null references discovery_candidates(id) on delete cascade,
  session_id uuid references discovery_sessions(id) on delete set null,
  observed_at timestamptz not null,
  ra_deg double precision check (ra_deg is null or ra_deg >= 0 and ra_deg < 360),
  dec_deg double precision check (dec_deg is null or dec_deg between -90 and 90),
  positional_uncertainty_arcsec double precision check (positional_uncertainty_arcsec is null or positional_uncertainty_arcsec >= 0),
  magnitude double precision,
  photometric_band text,
  measurement_method text not null default 'manual',
  source_reference text,
  notes text,
  created_at timestamptz not null default now(),
  check ((ra_deg is null) = (dec_deg is null))
);

create table if not exists discovery_images (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  candidate_id uuid references discovery_candidates(id) on delete cascade,
  observation_id uuid references discovery_observations(id) on delete cascade,
  file_name text not null,
  media_type text not null,
  byte_size bigint check (byte_size is null or byte_size >= 0),
  sha256 text,
  storage_key text,
  captured_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists discovery_matches (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  candidate_id uuid not null references discovery_candidates(id) on delete cascade,
  catalogue text not null,
  matched_designation text,
  angular_separation_arcsec double precision,
  match_status text not null default 'unreviewed' check (match_status in ('unreviewed','possible_match','confirmed_match','no_match')),
  queried_at timestamptz not null default now(),
  response_metadata jsonb not null default '{}'::jsonb
);

create table if not exists discovery_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  candidate_id uuid not null references discovery_candidates(id) on delete cascade,
  review_status text not null check (review_status in ('needs_more_data','false_positive','known_object','measurement_validated','ready_for_external_review')),
  review_notes text,
  created_at timestamptz not null default now()
);

create index if not exists discovery_sessions_user_started_idx on discovery_sessions(user_id, started_at desc);
create index if not exists discovery_candidates_user_created_idx on discovery_candidates(user_id, created_at desc);
create index if not exists discovery_candidates_type_status_idx on discovery_candidates(user_id, candidate_type, status);
create index if not exists discovery_observations_candidate_time_idx on discovery_observations(candidate_id, observed_at);
create index if not exists discovery_observations_user_time_idx on discovery_observations(user_id, observed_at desc);
create index if not exists discovery_images_candidate_idx on discovery_images(candidate_id);
create index if not exists discovery_matches_candidate_idx on discovery_matches(candidate_id, queried_at desc);
create index if not exists discovery_reviews_candidate_idx on discovery_reviews(candidate_id, created_at desc);

alter table discovery_sessions enable row level security;
alter table discovery_candidates enable row level security;
alter table discovery_observations enable row level security;
alter table discovery_images enable row level security;
alter table discovery_matches enable row level security;
alter table discovery_reviews enable row level security;
alter table discovery_sessions force row level security;
alter table discovery_candidates force row level security;
alter table discovery_observations force row level security;
alter table discovery_images force row level security;
alter table discovery_matches force row level security;
alter table discovery_reviews force row level security;

drop policy if exists discovery_sessions_owner on discovery_sessions;
create policy discovery_sessions_owner on discovery_sessions using (user_id = current_setting('app.user_id', true)) with check (user_id = current_setting('app.user_id', true));
drop policy if exists discovery_candidates_owner on discovery_candidates;
create policy discovery_candidates_owner on discovery_candidates using (user_id = current_setting('app.user_id', true)) with check (user_id = current_setting('app.user_id', true));
drop policy if exists discovery_observations_owner on discovery_observations;
create policy discovery_observations_owner on discovery_observations using (user_id = current_setting('app.user_id', true)) with check (user_id = current_setting('app.user_id', true));
drop policy if exists discovery_images_owner on discovery_images;
create policy discovery_images_owner on discovery_images using (user_id = current_setting('app.user_id', true)) with check (user_id = current_setting('app.user_id', true));
drop policy if exists discovery_matches_owner on discovery_matches;
create policy discovery_matches_owner on discovery_matches using (user_id = current_setting('app.user_id', true)) with check (user_id = current_setting('app.user_id', true));
drop policy if exists discovery_reviews_owner on discovery_reviews;
create policy discovery_reviews_owner on discovery_reviews using (user_id = current_setting('app.user_id', true)) with check (user_id = current_setting('app.user_id', true));

commit;
