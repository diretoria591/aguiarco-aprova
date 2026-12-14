-- Limite por dia: alterações do mesmo cliente no mesmo dia contam como 1 demanda (ex.: 5 posts da Valéria = 1).
create or replace function public.carga_dia(p_profile uuid, p_dia date)
returns integer language sql stable security definer set search_path = public as $$
  select (
    (select count(distinct coalesce(a.client_id::text, e.id::text)) from alteracao_etapas e join alteracoes a on a.id = e.alteracao_id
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

-- a trava de quem grava direto no banco: alteração de um cliente que a pessoa já tem no dia não soma
create or replace function public.limite_dia_guard()
returns trigger language plpgsql set search_path = public as $$
declare
  mx int; n int; nome text; cli uuid;
begin
  if session_user <> 'postgres' or coalesce(current_setting('aprova.urgente', true), '') = 'on' then return new; end if;
  if new.profile_id is null or new.due_date is null or new.due_date < (now() at time zone 'America/Sao_Paulo')::date then return new; end if;
  if tg_table_name = 'tarefas' then
    if new.origem = 'rotina' then return new; end if;
  end if;
  -- (o new de outras tabelas não tem alteracao_id: lê pelo jsonb, senão o plpgsql quebra)
  if tg_table_name = 'alteracao_etapas' then
    execute 'select client_id from public.alteracoes where id = $1' into cli using (to_jsonb(new)->>'alteracao_id')::uuid;
    if cli is not null and exists (
      select 1 from alteracao_etapas e join alteracoes a on a.id = e.alteracao_id
       where e.profile_id = new.profile_id and e.due_date = new.due_date and e.status in ('aguardando', 'fazendo') and a.status = 'fazendo' and a.client_id = cli) then
      return new;
    end if;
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
