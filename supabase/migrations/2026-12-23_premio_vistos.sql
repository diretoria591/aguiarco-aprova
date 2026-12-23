create table if not exists public.premio_vistos (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  mes text not null,
  visto_em timestamptz not null default now(),
  terminou boolean not null default false,
  primary key (profile_id, mes)
);
alter table public.premio_vistos enable row level security;
create policy premio_vistos_ler on public.premio_vistos for select to authenticated using (true);
create policy premio_vistos_inserir on public.premio_vistos for insert to authenticated with check (profile_id = auth.uid());
create policy premio_vistos_atualizar on public.premio_vistos for update to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());
