-- WhatsApp do Aprova (API oficial da Meta, número só do Aprova).
-- profiles.whatsapp: número de cada pessoa da equipe (para os avisos importantes).
-- whatsapp_envios: cada mensagem enviada (ou tentada). A chave única evita mensagem repetida,
-- porque os disparos rodam a cada 10 minutos.

alter table public.profiles add column if not exists whatsapp text;

create table if not exists public.whatsapp_envios (
  id          uuid primary key default gen_random_uuid(),
  chave       text not null unique,
  tipo        text not null,
  modelo      text not null,
  para        text not null,
  parametros  jsonb not null default '[]'::jsonb,
  client_id   uuid references public.clients(id) on delete set null,
  profile_id  uuid references public.profiles(id) on delete set null,
  status      text not null default 'enviando' check (status in ('enviando', 'enviado', 'falhou', 'teste')),
  erro        text,
  wa_id       text,
  created_at  timestamptz not null default now()
);
create index if not exists whatsapp_envios_client_idx on public.whatsapp_envios (client_id, tipo, created_at desc);

-- respostas que chegam no número do Aprova (encaminhadas para a estrategista do cliente)
create table if not exists public.whatsapp_recebidas (
  id          uuid primary key default gen_random_uuid(),
  wa_msg_id   text not null unique,
  de          text not null,
  nome        text,
  texto       text,
  tipo        text,
  client_id   uuid references public.clients(id) on delete set null,
  profile_id  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);

alter table public.whatsapp_envios enable row level security;
alter table public.whatsapp_recebidas enable row level security;

drop policy if exists "equipe lê envios do whatsapp" on public.whatsapp_envios;
create policy "equipe lê envios do whatsapp" on public.whatsapp_envios for select to authenticated using (is_team());
drop policy if exists "equipe lê recebidas do whatsapp" on public.whatsapp_recebidas;
create policy "equipe lê recebidas do whatsapp" on public.whatsapp_recebidas for select to authenticated using (is_team());

-- Ranking: radar parado (a partir de jan/2027). −5 pontos por dia útil em que o aviso ficou
-- à mostra sem a pessoa marcar "Tô ciente" ou "Resolvido". Um registro por aviso por dia.
create table if not exists public.radar_penalidades (
  id          uuid primary key default gen_random_uuid(),
  radar_id    uuid not null references public.radar(id) on delete cascade,
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  dia         date not null,
  titulo      text not null default '',
  created_at  timestamptz not null default now(),
  unique (radar_id, dia)
);
create index if not exists radar_penalidades_profile_idx on public.radar_penalidades (profile_id, dia);
alter table public.radar_penalidades enable row level security;
drop policy if exists "equipe lê penalidades do radar" on public.radar_penalidades;
create policy "equipe lê penalidades do radar" on public.radar_penalidades for select to authenticated using (is_team());
