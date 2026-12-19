-- OrbitScope Solar Explorer Better Auth and user-owned data schema.
-- Run only against the dedicated OrbitScope Neon database.
create table if not exists "user" (id text primary key, name text not null, email text not null unique, "emailVerified" boolean not null default false, image text, "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now());
create table if not exists "session" (id text primary key, "expiresAt" timestamptz not null, token text not null unique, "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now(), "ipAddress" text, "userAgent" text, "userId" text not null references "user"(id) on delete cascade);
create index if not exists session_user_id_idx on "session"("userId");
create table if not exists "account" (id text primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user"(id) on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, scope text, password text, "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now());
create index if not exists account_user_id_idx on "account"("userId");
create table if not exists "verification" (id text primary key, identifier text not null, value text not null, "expiresAt" timestamptz not null, "createdAt" timestamptz default now(), "updatedAt" timestamptz default now());
create index if not exists verification_identifier_idx on "verification"(identifier);
create table if not exists orbit_user_preferences (user_id text primary key references "user"(id) on delete cascade, display_name text, preferred_timezone text not null default 'UTC', preferred_units text not null default 'metric' check (preferred_units in ('metric','imperial')), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists orbit_saved_objects (id uuid primary key default gen_random_uuid(), owner_id text not null references "user"(id) on delete cascade, object_type text not null, object_designation text not null, label text, notes text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(owner_id, object_type, object_designation));
create index if not exists orbit_saved_objects_owner_idx on orbit_saved_objects(owner_id);
create table if not exists orbit_event_alerts (id uuid primary key default gen_random_uuid(), owner_id text not null references "user"(id) on delete cascade, event_type text not null, event_key text not null, lead_minutes integer not null default 60 check (lead_minutes between 0 and 43200), enabled boolean not null default true, created_at timestamptz not null default now(), unique(owner_id, event_type, event_key));
create index if not exists orbit_event_alerts_owner_idx on orbit_event_alerts(owner_id);
alter table orbit_user_preferences enable row level security;
alter table orbit_saved_objects enable row level security;
alter table orbit_event_alerts enable row level security;
alter table orbit_user_preferences force row level security;
alter table orbit_saved_objects force row level security;
alter table orbit_event_alerts force row level security;
drop policy if exists orbit_preferences_owner on orbit_user_preferences;
create policy orbit_preferences_owner on orbit_user_preferences using (user_id = current_setting('app.user_id', true)) with check (user_id = current_setting('app.user_id', true));
drop policy if exists orbit_saved_objects_owner on orbit_saved_objects;
create policy orbit_saved_objects_owner on orbit_saved_objects using (owner_id = current_setting('app.user_id', true)) with check (owner_id = current_setting('app.user_id', true));
drop policy if exists orbit_event_alerts_owner on orbit_event_alerts;
create policy orbit_event_alerts_owner on orbit_event_alerts using (owner_id = current_setting('app.user_id', true)) with check (owner_id = current_setting('app.user_id', true));
