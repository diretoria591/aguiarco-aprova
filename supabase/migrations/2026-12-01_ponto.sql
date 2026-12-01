-- Aguiar&Co Aprova · aba Ponto (Eduarda e Carol)
-- Rode uma vez no Supabase: SQL Editor → New query → cole tudo → Run. Pode rodar de novo.
--
-- Cada batida é uma linha: início do expediente, saída para o almoço, volta do almoço e fim do
-- expediente. O horário é sempre o do servidor na hora do clique (ninguém escolhe a hora).
-- Cada pessoa vê só as próprias batidas; a dona vê todas e pode ajustar ou apagar uma batida.

create table if not exists public.ponto_registros (
  id         uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  tipo       text not null check (tipo in ('entrada', 'almoco_saida', 'almoco_volta', 'saida')),
  at         timestamptz not null default now(),
  dia        date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  ajustado   boolean not null default false,
  created_at timestamptz not null default now()
);

-- uma batida de cada tipo por pessoa e por dia (clique duplo não duplica)
create unique index if not exists ponto_registros_unico on public.ponto_registros (profile_id, dia, tipo);
create index if not exists ponto_registros_dia on public.ponto_registros (dia);

-- Batida nova: sempre de quem está logado e com a hora de agora. Ajuste (só a dona): recalcula o dia.
create or replace function public.ponto_registros_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.profile_id := auth.uid();
    new.at := now();
    new.ajustado := false;
  else
    new.profile_id := old.profile_id;
    new.tipo := old.tipo;
    new.ajustado := new.at is distinct from old.at or old.ajustado;
  end if;
  new.dia := (new.at at time zone 'America/Sao_Paulo')::date;
  return new;
end $$;

drop trigger if exists ponto_registros_guard on public.ponto_registros;
create trigger ponto_registros_guard before insert or update on public.ponto_registros
  for each row execute function public.ponto_registros_guard();

alter table public.ponto_registros enable row level security;

drop policy if exists "ponto le os proprios" on public.ponto_registros;
create policy "ponto le os proprios" on public.ponto_registros
  for select to authenticated using (profile_id = auth.uid() or public.is_owner());

drop policy if exists "ponto bate o proprio" on public.ponto_registros;
create policy "ponto bate o proprio" on public.ponto_registros
  for insert to authenticated with check (public.is_team() and profile_id = auth.uid());

drop policy if exists "ponto dona ajusta" on public.ponto_registros;
create policy "ponto dona ajusta" on public.ponto_registros
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists "ponto dona apaga" on public.ponto_registros;
create policy "ponto dona apaga" on public.ponto_registros
  for delete to authenticated using (public.is_owner());

-- Libera a aba "Ponto" para a Eduarda e a Carol (mantém as abas que elas já têm).
-- Para mais alguém bater ponto: aba Equipe → marque "Ponto" na pessoa.
update public.profiles p
   set sections = array_append(
         coalesce(p.sections, case p.role
           when 'scheduler' then array['agendamento', 'roteiros', 'numeros']
           when 'admin' then array['clientes', 'agendamento', 'roteiros', 'cobrar', 'lembretes', 'ideias', 'rodadas']
           else array['clientes', 'agendamento', 'roteiros', 'cobrar', 'lembretes', 'ideias'] end),
         'ponto')
 where (p.name ilike 'Eduarda%' or p.name ilike 'Carol%')
   and not coalesce('ponto' = any(p.sections), false);
