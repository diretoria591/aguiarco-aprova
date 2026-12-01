-- Aguiar&Co Aprova · aviso para a estrategista quando os números do mês ficam completos
-- Guarda quando a estrategista já recebeu o e-mail "números completos" de um mês, para não repetir.
-- Depois disso, cada atualização de números de um cliente dela manda um e-mail curto. Pode rodar de novo.
create table if not exists public.numeros_avisos (
  strategist_id uuid not null references public.profiles(id) on delete cascade,
  ref_month     text not null check (ref_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  sent_at       timestamptz not null default now(),
  primary key (strategist_id, ref_month)
);
alter table public.numeros_avisos enable row level security;
drop policy if exists "team full access numeros_avisos" on public.numeros_avisos;
create policy "team full access numeros_avisos" on public.numeros_avisos
  for all to authenticated using (public.is_team()) with check (public.is_team());
