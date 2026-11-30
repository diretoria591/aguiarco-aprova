-- Aguiar&Co Aprova · Alterações no perfil e conversa nas demandas
-- Pode rodar de novo.

-- ---------------------------------------------------------------------
-- Alterações no perfil (foto, bio, link da bio, fixar post, destaques…) em qualquer rede.
-- O cliente pode não estar cadastrado: aí vai só o nome digitado.
-- fazendo: com a pessoa · revisao: feito, Kim/João conferem · concluido · cancelado
-- ---------------------------------------------------------------------
create table if not exists public.perfil_pedidos (
  id              uuid primary key default gen_random_uuid(),
  client_id       uuid references public.clients (id) on delete set null,
  client_name     text not null default '',
  redes           text[] not null default '{}',
  -- checklist: [{ tipo, detalhe, feito }]
  itens           jsonb not null default '[]'::jsonb,
  observacao      text not null default '',
  anexo_url       text not null default '',
  anexo_path      text not null default '',
  profile_id      uuid references public.profiles (id) on delete set null,
  assignee_name   text not null default '',
  due_date        date,
  status          text not null default 'fazendo' check (status in ('fazendo', 'revisao', 'concluido', 'cancelado')),
  entrega_note    text not null default '',
  back_note       text not null default '',
  delivered_at    timestamptz,
  done_at         timestamptz,
  done_by         text not null default '',
  created_by      uuid references public.profiles (id) on delete set null,
  created_by_name text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists perfil_pedidos_status_idx on public.perfil_pedidos (status);
create index if not exists perfil_pedidos_profile_idx on public.perfil_pedidos (profile_id, status);
create index if not exists perfil_pedidos_created_by_idx on public.perfil_pedidos (created_by, status);
alter table public.perfil_pedidos enable row level security;
drop policy if exists "team full access perfil_pedidos" on public.perfil_pedidos;
create policy "team full access perfil_pedidos" on public.perfil_pedidos
  for all to authenticated using (public.is_team()) with check (public.is_team());

-- ---------------------------------------------------------------------
-- Conversa em qualquer demanda (quem pediu ↔ quem faz).
-- kind: roteiro (pedidos de texto) · alteracao · design · planejamento · perfil
-- ---------------------------------------------------------------------
create table if not exists public.demanda_comentarios (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('roteiro', 'alteracao', 'design', 'planejamento', 'perfil')),
  ref_id       uuid not null,
  author_id    uuid references public.profiles (id) on delete set null,
  author_name  text not null default '',
  body         text not null check (length(body) between 1 and 4000),
  -- quem pediu a demanda e quem faz (para saber de quem é a vez de ler)
  creator_id   uuid references public.profiles (id) on delete set null,
  assignee_ids uuid[] not null default '{}',
  -- true: quem faz escrevendo para quem pediu
  to_creator   boolean not null default false,
  read_by      uuid[] not null default '{}',
  created_at   timestamptz not null default now()
);
create index if not exists demanda_comentarios_ref_idx on public.demanda_comentarios (kind, ref_id, created_at);
create index if not exists demanda_comentarios_creator_idx on public.demanda_comentarios (creator_id);
alter table public.demanda_comentarios enable row level security;
drop policy if exists "team full access demanda_comentarios" on public.demanda_comentarios;
create policy "team full access demanda_comentarios" on public.demanda_comentarios
  for all to authenticated using (public.is_team()) with check (public.is_team());

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'perfil_pedidos') then
    alter publication supabase_realtime add table public.perfil_pedidos;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'demanda_comentarios') then
    alter publication supabase_realtime add table public.demanda_comentarios;
  end if;
end $$;
