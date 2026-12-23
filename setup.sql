-- Already applied to your project. Safe to run again.
create table if not exists public.app_updates (
  id bigint generated always as identity primary key,
  version text not null unique check (version ~ '^\d+\.\d+\.\d+$'),
  title text not null,
  notes text[] not null default '{}',
  released_at timestamptz not null default now(),
  emailed_at timestamptz
);
alter table public.app_updates enable row level security;
drop policy if exists "anyone can read updates" on public.app_updates;
create policy "anyone can read updates" on public.app_updates for select to anon, authenticated using (true);
create table if not exists public.email_unsubscribes (email text primary key, created_at timestamptz not null default now());
alter table public.email_unsubscribes enable row level security;

-- Release a new version (also bump APP_VERSION in index.html and CACHE in sw.js):
-- insert into public.app_updates (version, title, notes) values
--   ('1.2.0', 'Three new cars', array['Rock Crawler 4x4','Baja Trophy Truck','Safari Jeep']);
