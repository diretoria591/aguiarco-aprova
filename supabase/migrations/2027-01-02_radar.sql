-- Radar: aviso fixo no topo do painel de alguém (não é demanda). "Tô ciente" esconde por alguns dias úteis;
-- "Resolvido" fecha de vez.
create table if not exists public.radar (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  titulo text not null,
  detalhe text not null default '',
  mostrar_em date not null default current_date,
  voltar_uteis int not null default 4,
  status text not null default 'aberto' check (status in ('aberto', 'resolvido')),
  ciente_em timestamptz,
  ciente_n int not null default 0,
  resolvido_em timestamptz,
  created_by_name text not null default '',
  created_at timestamptz not null default now()
);
alter table public.radar enable row level security;
drop policy if exists "team radar" on public.radar;
create policy "team radar" on public.radar for all to authenticated using (is_team()) with check (is_team());
alter table public.radar add column if not exists feito_label text not null default 'Resolvido';
