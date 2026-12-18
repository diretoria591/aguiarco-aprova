-- Boletos para pagar (só a dona): guias que a contadora manda por e-mail, lidas do Gmail conectado (só leitura).
create table if not exists public.boletos (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  gmail_id text not null unique,
  remetente text not null default '',
  assunto text not null default '',
  resumo text not null default '',
  vencimento date,
  valor numeric(12,2),
  anexos jsonb not null default '[]'::jsonb,
  recebido_em timestamptz not null default now(),
  pago_em timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists boletos_profile_idx on public.boletos (profile_id, pago_em, vencimento);
alter table public.boletos enable row level security;
drop policy if exists "boletos da dona" on public.boletos;
create policy "boletos da dona" on public.boletos for all using (profile_id = auth.uid()) with check (profile_id = auth.uid());
