-- O que o planejamento estratégico prometeu ao cliente, mês a mês (lido do Canva).
-- Aparece como lembrete nas demandas de texto do cliente (calendário, roteiro, stories…) daquele mês.
create table if not exists public.planejamento_meses (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  ref_month text not null,               -- 'YYYY-MM'
  tema text not null default '',
  objetivo text not null default '',
  datas text not null default '',
  campanhas text not null default '',
  acoes text not null default '',
  quadros text not null default '',      -- quadros fixos do planejamento
  fonte_nome text not null default '',   -- nome do planejamento no Canva
  fonte_url text not null default '',    -- link do Canva
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, ref_month)
);
alter table public.planejamento_meses enable row level security;
drop policy if exists planejamento_meses_team on public.planejamento_meses;
create policy planejamento_meses_team on public.planejamento_meses for all using (public.is_team()) with check (public.is_team());
