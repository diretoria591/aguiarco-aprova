-- Carga do dia conta também o que já foi entregue adiantado (o dia continua sendo da pessoa).
-- Só não contam as canceladas e as artes passadas para outra pessoa.
create or replace function public.carga_dia(p_profile uuid, p_dia date)
 returns integer
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select (
    (select count(distinct coalesce(a.client_id::text, e.id::text)) from alteracao_etapas e join alteracoes a on a.id = e.alteracao_id
      where e.profile_id = p_profile and e.due_date = p_dia and e.status <> 'cancelado')
  + (select count(*) from roteiro_pedidos where profile_id = p_profile and due_date = p_dia and status <> 'cancelado')
  + (select count(*) from design_pedidos where profile_id = p_profile and due_date = p_dia and status <> 'cancelado' and passado_para is null)
  + (select count(*) from planejamentos where profile_id = p_profile and due_date = p_dia and status <> 'cancelado')
  + (select count(*) from perfil_pedidos where profile_id = p_profile and due_date = p_dia and status <> 'cancelado')
  + (select count(*) from tarefas where profile_id = p_profile and due_date = p_dia and status <> 'cancelado' and origem <> 'rotina')
  + (select count(*) from roteiro_pedidos where status in ('fazendo', 'revisao') and depois is not null
      and coalesce(depois->>'design_id', '') = '' and depois->>'profile_id' = p_profile::text and depois->>'due_date' = p_dia::text)
  )::int;
$function$;
