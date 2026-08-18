create table if not exists sensor_readings (
  id bigserial primary key,
  device_id text not null,
  role text not null check (role in ('INDOOR', 'OUTDOOR')),
  boot_id text not null,
  seq bigint not null check (seq >= 0),
  captured_at timestamptz null,
  received_at timestamptz not null default now(),
  temperature_c numeric(8,3) not null,
  humidity_pct numeric(7,3) not null,
  pressure_hpa numeric(9,3) not null,
  door_state text null check (door_state is null or door_state in ('OPEN', 'CLOSED')),
  rssi_dbm integer null,
  firmware_version text not null,
  constraint sensor_readings_device_boot_seq_uq unique (device_id, boot_id, seq),
  constraint sensor_readings_role_door_ck check (
    (role = 'INDOOR' and door_state is not null) or
    (role = 'OUTDOOR' and door_state is null)
  )
);

create index if not exists sensor_readings_time_idx
  on sensor_readings (coalesce(captured_at, received_at) desc);

create index if not exists sensor_readings_role_time_idx
  on sensor_readings (role, coalesce(captured_at, received_at) desc);

create table if not exists door_events (
  id bigserial primary key,
  opened_at timestamptz not null,
  closed_at timestamptz null,
  duration_s numeric(10,3) null,
  source_device_id text not null default 'indoor-a',
  created_at timestamptz not null default now()
);

create table if not exists experiments (
  id bigserial primary key,
  experiment_code text not null unique,
  started_at timestamptz not null,
  ended_at timestamptz null,
  planned_door_duration_s numeric(10,3) null,
  initial_delta_t_c numeric(8,3) null,
  notes text null,
  created_at timestamptz not null default now()
);
