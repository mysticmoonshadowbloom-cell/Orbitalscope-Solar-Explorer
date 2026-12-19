-- Add explicit celestial reference-frame metadata to discovery measurements.
alter table discovery_observations
  add column if not exists coordinate_frame text not null default 'unspecified'
    check (coordinate_frame in ('ICRS','FK5','apparent','unspecified')),
  add column if not exists equinox text;
