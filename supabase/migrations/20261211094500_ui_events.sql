-- Hafif tıklama analitiği (çerezsiz, toplu action sayaçları)
create table if not exists public.ui_events (
  id bigint generated always as identity primary key,
  action text not null,
  count integer not null default 1 check (count > 0 and count < 1000),
  created_at timestamptz not null default now()
);

create index if not exists ui_events_action_created_idx on public.ui_events (action, created_at desc);

alter table public.ui_events enable row level security;
-- Yalnızca service_role yazabilir / okuyabilir (anon/authenticated erişimi kapalı).
