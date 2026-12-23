-- Lembretes por WhatsApp para parceiros de fora da equipe (modelo aprova_lembrete_parceiro_v1).
-- enviar_em: uma vez nessa data. dia_mes: todo mês nesse dia. hora: horário de Brasília.
create table if not exists public.lembretes_parceiros (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  whatsapp text not null,
  texto text not null,
  dia_mes int check (dia_mes between 1 and 28),
  enviar_em date,
  hora int not null default 9 check (hora between 6 and 20),
  ativo boolean not null default true,
  ultimo_envio date,
  ultimo_erro text,
  created_by_name text,
  created_at timestamptz not null default now(),
  check (dia_mes is not null or enviar_em is not null)
);
alter table public.lembretes_parceiros enable row level security;
create policy lembretes_parceiros_team on public.lembretes_parceiros for all using (public.is_team()) with check (public.is_team());
