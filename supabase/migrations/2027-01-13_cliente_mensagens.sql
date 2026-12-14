-- Bate-papo geral do cliente: mensagens da equipe sobre o cliente, sem precisar de uma demanda.
-- (As mensagens sobre uma demanda continuam em demanda_comentarios, no histórico da própria demanda.)
create table if not exists public.cliente_mensagens (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  author_name text not null default '',
  body text not null check (length(body) between 1 and 4000),
  read_by uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists cliente_mensagens_client_idx on public.cliente_mensagens(client_id, created_at);
alter table public.cliente_mensagens enable row level security;
drop policy if exists "team manages cliente_mensagens" on public.cliente_mensagens;
create policy "team manages cliente_mensagens" on public.cliente_mensagens for all to authenticated using (public.is_team()) with check (public.is_team());
