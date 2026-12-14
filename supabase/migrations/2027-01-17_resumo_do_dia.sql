-- Resumo do dia por e-mail (um por pessoa por dia, no começo do expediente) e lembrete de mensagem sem resposta (2h).
create table if not exists public.resumo_envios (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  dia date not null,
  enviado_em timestamptz not null default now(),
  itens int not null default 0,
  primary key (profile_id, dia)
);
alter table public.resumo_envios enable row level security;
-- só o servidor (service role) lê e escreve
alter table public.demanda_comentarios add column if not exists lembrete_em timestamptz;
-- (aplicado junto: resumo de 14/12 marcado como enviado para ninguém receber à noite)
