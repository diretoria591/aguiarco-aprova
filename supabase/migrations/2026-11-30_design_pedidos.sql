-- Aguiar&Co Aprova · Demandas de design
-- A Renata entrega um texto (com o link do Google Doc) e encaminha para a designer criar a arte.
-- A designer abre o Doc pelo link, anexa o link da arte (Canva/Drive) e entrega para conferência.
-- No Aprova só ficam os links: o conteúdo continua no Google Docs. Pode rodar de novo.

-- quem faz arte (aparece na escolha de designer e ganha a seção Design)
alter table public.profiles add column if not exists does_design boolean not null default false;
update public.profiles set does_design = true where name in ('Brenda', 'Carol');
update public.profiles set sections = array_append(sections, 'design')
 where does_design and sections is not null and not ('design' = any (sections));

create table if not exists public.design_pedidos (
  id            uuid primary key default gen_random_uuid(),
  -- demanda de texto de onde veio (copy, roteiro, texto…)
  pedido_id     uuid references public.roteiro_pedidos (id) on delete set null,
  client_id     uuid references public.clients (id) on delete cascade,
  -- só o link do Google Doc (o conteúdo não entra no Aprova)
  doc_url       text not null default '',
  profile_id    uuid references public.profiles (id) on delete set null,
  designer_name text not null default '',
  formato       text not null check (formato in ('feed', 'carrossel', 'capa_reels', 'story')),
  publish_date  date,
  due_date      date,
  referencias   text not null default '',
  observacoes   text not null default '',
  -- aguardando: na fila · fazendo: a designer começou · revisao: esperando quem pediu conferir
  -- entregue: arte conferida · cancelado
  status        text not null default 'aguardando' check (status in ('aguardando', 'fazendo', 'revisao', 'entregue', 'cancelado')),
  -- link da arte (Canva/Drive)
  arte_url      text not null default '',
  entrega_note  text not null default '',
  back_note     text not null default '',
  -- material criado para o cliente aprovar (fluxo atual de posts)
  post_id       uuid references public.posts (id) on delete set null,
  created_by    uuid references public.profiles (id) on delete set null,
  created_by_name text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  started_at    timestamptz,
  delivered_at  timestamptz,
  done_at       timestamptz
);
create index if not exists design_pedidos_status_idx on public.design_pedidos (status);
create index if not exists design_pedidos_profile_idx on public.design_pedidos (profile_id, status);
create index if not exists design_pedidos_pedido_idx on public.design_pedidos (pedido_id);
create index if not exists design_pedidos_created_by_idx on public.design_pedidos (created_by, status);

alter table public.design_pedidos enable row level security;
drop policy if exists "team full access design_pedidos" on public.design_pedidos;
create policy "team full access design_pedidos" on public.design_pedidos
  for all to authenticated using (public.is_team()) with check (public.is_team());

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'design_pedidos'
  ) then
    alter publication supabase_realtime add table public.design_pedidos;
  end if;
end $$;
