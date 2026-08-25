create table if not exists devices (
  device_id text primary key,
  role text not null check (role in ('INDOOR', 'OUTDOOR')),
  label text not null,
  expected boolean not null default true,
  created_at timestamptz not null default now()
);

insert into devices (device_id, role, label, expected) values
  ('indoor-a', 'INDOOR', 'Indoor Node A', true),
  ('outdoor-b', 'OUTDOOR', 'Outdoor Node B', true)
on conflict (device_id) do nothing;
