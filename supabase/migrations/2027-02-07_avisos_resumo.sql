-- Um e-mail por dia: avisos que iam soltos por e-mail ficam guardados para o resumo do dia.
create table if not exists public.avisos_resumo (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  tag text not null,
  assunto text not null,
  texto text not null default '',
  path text not null default '/dashboard',
  created_at timestamptz not null default now(),
  incluido_em timestamptz
);
create index if not exists avisos_resumo_pendentes on public.avisos_resumo (profile_id) where incluido_em is null;
alter table public.avisos_resumo enable row level security;
drop policy if exists avisos_resumo_team on public.avisos_resumo;
create policy avisos_resumo_team on public.avisos_resumo for all using (public.is_team()) with check (public.is_team());
