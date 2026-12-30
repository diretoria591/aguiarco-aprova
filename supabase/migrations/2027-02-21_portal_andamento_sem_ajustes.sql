-- Pedido da Kim: os ajustes de publicação não aparecem no "Em andamento" (variam muito), para nenhum cliente.
create or replace function public.portal_andamento(p_token text)
returns table(tipo text, titulo text, sub text, due date, n integer)
language plpgsql stable security definer set search_path to 'public'
as $function$
declare c public.clients;
begin
  c := public._portal_client(p_token);
  return query
    select 'tarefa'::text, t.titulo, ''::text, t.due_date, 1
      from tarefas t where t.client_id = c.id and t.status = 'fazendo' and t.mostrar_cliente and t.due_date is not null
    union all
    select 'arte', d.nome, coalesce(d.formato, ''), d.due_date, 1
      from design_pedidos d where d.client_id = c.id and d.status in ('aguardando', 'fazendo', 'revisao')
       and d.passado_para is null and d.post_id is null and d.due_date is not null
    union all
    select 'texto', coalesce(nullif(r.nome, ''), ''), coalesce(r.tipo, ''), r.due_date, coalesce(r.quantidade, 1)
      from roteiro_pedidos r where r.client_id = c.id and r.status in ('fazendo', 'revisao') and r.due_date is not null
    union all
    select 'planejamento', ''::text, coalesce(p.ref_month, ''), p.due_date, 1
      from planejamentos p where p.client_id = c.id and p.status = 'aguardando' and p.due_date is not null;
end $function$;
