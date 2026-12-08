-- Ranking do mês (disputa saudável): quem participa, o "Já vi" do aviso e as ganhadoras
alter table public.profiles add column if not exists ranking boolean not null default false;
update public.profiles set ranking = true where id in (
  '2d347bd6-9ae2-44c3-ba02-d1126c7750d1', -- Renata
  '2df7901e-7a02-4647-a661-f4f264f35e42', -- Eduarda
  '729653d1-5e2a-472e-acf2-49bcda53c4b4', -- Carol
  '9fe0aaa5-63c0-43d9-b378-180008f62c91'  -- Brenda
);

create table if not exists public.ranking_vistos (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  mes text not null,
  visto_em timestamptz not null default now(),
  ordem jsonb not null default '[]'::jsonb
);
alter table public.ranking_vistos enable row level security;
drop policy if exists "own ranking_vistos" on public.ranking_vistos;
create policy "own ranking_vistos" on public.ranking_vistos for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

create table if not exists public.ranking_ganhadoras (
  ref_month text primary key,
  profile_id uuid references public.profiles(id) on delete set null,
  nome text not null default '',
  pontos numeric not null default 0,
  podio jsonb not null default '[]'::jsonb,
  premio text not null default '',
  created_at timestamptz not null default now()
);
alter table public.ranking_ganhadoras enable row level security;
drop policy if exists "team reads ranking_ganhadoras" on public.ranking_ganhadoras;
create policy "team reads ranking_ganhadoras" on public.ranking_ganhadoras for select to authenticated using (public.is_team());
drop policy if exists "owner updates ranking_ganhadoras" on public.ranking_ganhadoras;
create policy "owner updates ranking_ganhadoras" on public.ranking_ganhadoras for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.owner)) with check (true);

-- o ranking atualiza na hora: as demandas que ainda não avisam o Realtime passam a avisar
do $$
declare t text;
begin
  foreach t in array array['alteracao_etapas', 'tarefas', 'relatorios'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- demandas feitas fora do Aprova (Bitrix) que a pessoa lança para contar no ranking
create table if not exists public.ranking_manuais (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  titulo text not null,
  cliente text not null default '',
  inicio date not null,
  prazo date not null,
  entregue date not null,
  created_at timestamptz not null default now()
);
create index if not exists ranking_manuais_prazo on public.ranking_manuais (prazo);
alter table public.ranking_manuais enable row level security;
drop policy if exists "team reads ranking_manuais" on public.ranking_manuais;
create policy "team reads ranking_manuais" on public.ranking_manuais for select to authenticated using (public.is_team());
drop policy if exists "own inserts ranking_manuais" on public.ranking_manuais;
create policy "own inserts ranking_manuais" on public.ranking_manuais for insert to authenticated
  with check (profile_id = auth.uid() and public.is_team());
drop policy if exists "own or owner deletes ranking_manuais" on public.ranking_manuais;
create policy "own or owner deletes ranking_manuais" on public.ranking_manuais for delete to authenticated
  using (profile_id = auth.uid() or exists (select 1 from public.profiles p where p.id = auth.uid() and p.owner));
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ranking_manuais') then
    alter publication supabase_realtime add table public.ranking_manuais;
  end if;
end $$;

-- aviso único: "lance as demandas que você entregou no Bitrix" (some quando a pessoa clica em Terminei)
alter table public.profiles add column if not exists bitrix_ok_em timestamptz;
