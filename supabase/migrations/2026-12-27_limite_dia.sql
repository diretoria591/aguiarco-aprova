-- Limite de demandas por dia: 5 para cada pessoa da equipe (menos a Kim). Ajustável na aba Equipe.
-- A mesma conta do Aprova (src/lib/carga-server.ts) fica no banco: quem grava direto nas tabelas
-- (ex.: a IA do João, conectada ao Supabase) também recebe o "dia cheio" e precisa escolher outro dia.
-- Para mandar mesmo assim (muito urgente), na mesma transação: set local aprova.urgente = 'on';
update public.profiles set max_por_dia = 5 where max_por_dia is null and coalesce(owner, false) = false;

create or replace function public.carga_dia(p_profile uuid, p_dia date)
returns int language sql stable security definer set search_path = public as $$
  select (
    (select count(*) from alteracao_etapas e join alteracoes a on a.id = e.alteracao_id
      where e.profile_id = p_profile and e.due_date = p_dia and e.status in ('aguardando', 'fazendo') and a.status = 'fazendo')
  + (select count(*) from roteiro_pedidos where profile_id = p_profile and due_date = p_dia and status = 'fazendo')
  + (select count(*) from design_pedidos where profile_id = p_profile and due_date = p_dia and status in ('aguardando', 'fazendo'))
  + (select count(*) from planejamentos where profile_id = p_profile and due_date = p_dia and status = 'fazendo')
  + (select count(*) from perfil_pedidos where profile_id = p_profile and due_date = p_dia and status = 'fazendo')
  + (select count(*) from tarefas where profile_id = p_profile and due_date = p_dia and status = 'fazendo' and origem <> 'rotina')
  + (select count(*) from roteiro_pedidos where status in ('fazendo', 'revisao') and depois is not null
      and coalesce(depois->>'design_id', '') = '' and depois->>'profile_id' = p_profile::text and depois->>'due_date' = p_dia::text)
  )::int;
$$;

-- Só para quem grava direto no banco (conexão postgres: SQL/MCP). O site já confere antes (com o "Muito urgente"),
-- e o que passa pela API do Supabase (site, rotinas, página da Letícia) entra como "authenticator" e não passa por aqui.
create or replace function public.limite_dia_guard()
returns trigger language plpgsql set search_path = public as $$
declare
  mx int; n int; nome text;
begin
  if session_user <> 'postgres' or coalesce(current_setting('aprova.urgente', true), '') = 'on' then return new; end if;
  if new.profile_id is null or new.due_date is null or new.due_date < (now() at time zone 'America/Sao_Paulo')::date then return new; end if;
  if tg_table_name = 'tarefas' then
    if new.origem = 'rotina' then return new; end if;
  end if;
  select max_por_dia, coalesce(nullif(nickname, ''), split_part(name, ' ', 1)) into mx, nome from profiles where id = new.profile_id;
  if mx is null then return new; end if;
  n := public.carga_dia(new.profile_id, new.due_date);
  if n >= mx then
    raise exception 'Dia cheio: % já tem % demandas para % (limite % por dia). Escolha outro dia. Se for muito urgente, rode antes, na mesma transação: set local aprova.urgente = ''on'';',
      nome, n, to_char(new.due_date, 'DD/MM'), mx;
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['tarefas', 'roteiro_pedidos', 'design_pedidos', 'planejamentos', 'perfil_pedidos', 'alteracao_etapas'] loop
    execute format('drop trigger if exists limite_dia on public.%I', t);
    execute format('create trigger limite_dia before insert on public.%I for each row execute function public.limite_dia_guard()', t);
  end loop;
end $$;
