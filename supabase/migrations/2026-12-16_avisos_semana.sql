-- Aviso de semana cheia: toda quarta, o Aprova confere a semana seguinte de cada pessoa e avisa quem vai ter muita entrega.
create table if not exists public.avisos_semana (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  semana date not null,
  cheia boolean not null default false,
  total int not null default 0,
  created_at timestamptz not null default now(),
  primary key (profile_id, semana)
);
alter table public.avisos_semana enable row level security;
drop policy if exists "team reads avisos_semana" on public.avisos_semana;
create policy "team reads avisos_semana" on public.avisos_semana for select to authenticated using (public.is_team());
