-- Persistent, private meteorite-recovery reports and witness observations.
-- Apply only to the dedicated OrbitScope PREVIEW branch.
begin;

create table if not exists meteorite_recovery_reports (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  event_type text not null check (event_type in (
    'Possible meteorite fall',
    'Bright fireball / meteor sighting',
    'Possible recovered fragment',
    'Radar / eyewitness report'
  )),
  event_time timestamptz not null,
  event_time_local text not null,
  timezone_offset_minutes integer not null check (timezone_offset_minutes between -840 and 840),
  estimated_fall_latitude double precision not null check (estimated_fall_latitude between -90 and 90),
  estimated_fall_longitude double precision not null check (estimated_fall_longitude between -180 and 180),
  planning_radius_km integer not null check (planning_radius_km in (1,5,10,25)),
  observer_latitude double precision null check (observer_latitude is null or observer_latitude between -90 and 90),
  observer_longitude double precision null check (observer_longitude is null or observer_longitude between -180 and 180),
  observer_gps_accuracy_m double precision null check (observer_gps_accuracy_m is null or observer_gps_accuracy_m >= 0),
  evidence_notes text not null check (length(trim(evidence_notes)) between 1 and 4000),
  created_at timestamptz not null default now(),
  check ((observer_latitude is null) = (observer_longitude is null))
);

create index if not exists meteorite_recovery_reports_user_time_idx
  on meteorite_recovery_reports(user_id, event_time desc);

create table if not exists fireball_witness_observations (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  witness_label text not null check (length(trim(witness_label)) between 1 and 120),
  observed_at timestamptz not null,
  observed_time_local text not null,
  timezone_offset_minutes integer not null check (timezone_offset_minutes between -840 and 840),
  observer_latitude double precision not null check (observer_latitude between -90 and 90),
  observer_longitude double precision not null check (observer_longitude between -180 and 180),
  azimuth_true_north_deg double precision not null check (azimuth_true_north_deg >= 0 and azimuth_true_north_deg < 360),
  elevation_deg double precision null check (elevation_deg is null or elevation_deg between 0 and 90),
  duration_seconds double precision null check (duration_seconds is null or duration_seconds >= 0),
  observation_notes text not null default '' check (length(observation_notes) <= 4000),
  created_at timestamptz not null default now()
);

create index if not exists fireball_witness_observations_user_time_idx
  on fireball_witness_observations(user_id, observed_at desc);

commit;
