-- Agenda dos clientes: reuniões mensais e captações, lidas da agenda compartilhada do Google
-- "Clientes · Aguiar&Co" (endereço secreto iCal em AGENDA_ICS_URL, na Vercel).
-- Título no padrão "Reunião mensal · Cliente" ou "Captação · Cliente".
create table if not exists public.agenda_eventos (
  id             uuid primary key default gen_random_uuid(),
  uid            text not null unique,
  tipo           text not null check (tipo in ('reuniao', 'captacao')),
  client_id      uuid references public.clients(id) on delete set null,
  titulo         text not null default '',
  inicio         timestamptz not null,
  fim            timestamptz,
  local          text not null default '',
  link           text not null default '',
  convidados     text[] not null default '{}',
  status         text not null default 'agendado' check (status in ('agendado', 'cancelado')),
  -- confirmação do cliente pelo WhatsApp (3 dias antes)
  confirmacao    text not null default 'pendente' check (confirmacao in ('pendente', 'confirmado', 'remarcar')),
  confirmacao_em timestamptz,
  pedido_em      timestamptz,
  visto_em       timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists agenda_eventos_inicio_idx on public.agenda_eventos (inicio);
create index if not exists agenda_eventos_client_idx on public.agenda_eventos (client_id, inicio);
alter table public.agenda_eventos enable row level security;
drop policy if exists "equipe lê a agenda" on public.agenda_eventos;
create policy "equipe lê a agenda" on public.agenda_eventos for select to authenticated using (is_team());
