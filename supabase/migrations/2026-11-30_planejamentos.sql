-- Aguiar&Co Aprova · Planejamento estratégico
-- Kim ou João abrem a demanda para a estrategista do cliente → ela entrega (link) → apresenta ao cliente:
-- reunião marcada (com data) ou PDF pelo WhatsApp (já mandou, ou vai mandar num dia) → concluído.
-- Pode rodar de novo.

create table if not exists public.planejamentos (
  id              uuid primary key default gen_random_uuid(),
  client_id       uuid not null references public.clients (id) on delete cascade,
  profile_id      uuid references public.profiles (id) on delete set null,
  assignee_name   text not null default '',
  -- mês do planejamento
  ref_month       text not null check (ref_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  due_date        date,
  briefing        text not null default '',
  -- fazendo: com a estrategista · entregue: falta apresentar ao cliente · concluido · cancelado
  status          text not null default 'fazendo' check (status in ('fazendo', 'entregue', 'concluido', 'cancelado')),
  doc_url         text not null default '',
  delivered_at    timestamptz,
  -- como vai ser apresentado: reunião ou PDF pelo WhatsApp
  apresentacao    text not null default '' check (apresentacao in ('', 'reuniao', 'whatsapp')),
  meeting_date    date,
  whatsapp_date   date,
  pdf_url         text not null default '',
  pdf_path        text not null default '',
  done_at         timestamptz,
  done_by         text not null default '',
  created_by      uuid references public.profiles (id) on delete set null,
  created_by_name text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists planejamentos_status_idx on public.planejamentos (status);
create index if not exists planejamentos_profile_idx on public.planejamentos (profile_id, status);

alter table public.planejamentos enable row level security;
drop policy if exists "team full access planejamentos" on public.planejamentos;
create policy "team full access planejamentos" on public.planejamentos
  for all to authenticated using (public.is_team()) with check (public.is_team());

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'planejamentos'
  ) then
    alter publication supabase_realtime add table public.planejamentos;
  end if;
end $$;

-- a aba Planejamento para quem é estrategista de algum cliente
update public.profiles set sections = array_append(sections, 'planejamento')
 where sections is not null and not ('planejamento' = any (sections))
   and id in (select strategist_id from public.clients where strategist_id is not null);
