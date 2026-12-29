-- Pedido da Kim: no calendário de conteúdo, o cliente vê o prazo do DESIGN final, não o da copy.
-- Texto com esteira para a design: se a arte ainda não existe, aparece como arte com o prazo da design (depois.due_date);
-- se a arte já existe, o texto some (a arte já está na lista).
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
    -- texto sem esteira (ex.: copy dos stories): prazo do texto
    select 'texto', coalesce(nullif(r.nome, ''), ''), coalesce(r.tipo, ''), r.due_date, coalesce(r.quantidade, 1)
      from roteiro_pedidos r where r.client_id = c.id and r.status in ('fazendo', 'revisao') and r.due_date is not null
       and r.depois is null
    union all
    -- calendário com esteira e arte ainda não criada: prazo da design final
    select 'arte', coalesce(nullif(r.nome, ''), 'Calendário de conteúdo'), 'calendario', (r.depois->>'due_date')::date, 1
      from roteiro_pedidos r where r.client_id = c.id and r.status in ('fazendo', 'revisao')
       and r.depois is not null and coalesce(r.depois->>'design_id', '') = '' and coalesce(r.depois->>'due_date', '') <> ''
    union all
    select 'planejamento', ''::text, coalesce(p.ref_month, ''), p.due_date, 1
      from planejamentos p where p.client_id = c.id and p.status = 'aguardando' and p.due_date is not null;
end $function$;
