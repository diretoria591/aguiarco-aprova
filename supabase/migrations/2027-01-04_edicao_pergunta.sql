-- Pergunta para a editora num pedido de edição: ela responde na própria página dela (Minhas edições).
-- pergunta_mes: a pergunta é "de que mês foi esse vídeo?" (vídeos entregues fora do Aprova, ex.: pelo WhatsApp).
-- A resposta move a entrega ligada ao pedido para o mês certo: se foi de um mês anterior (já pago),
-- ela sai do mês atual e não entra de novo na conta.
alter table public.editora_pedidos add column if not exists pergunta text not null default '';
alter table public.editora_pedidos add column if not exists pergunta_mes boolean not null default false;
alter table public.editora_pedidos add column if not exists resposta text not null default '';
alter table public.editora_pedidos add column if not exists respondido_em timestamptz;

create or replace function public.editora_get(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.editoras;
begin
  e := public._editora(p_token);
  return jsonb_build_object(
    'nome', e.nome,
    'valor', e.valor_edicao,
    'clientes', coalesce((select jsonb_agg(c.name order by c.name) from public.clients c
                          where coalesce(c.situacao, 'ativo') = 'ativo'), '[]'::jsonb),
    'entregas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', x.id, 'cliente', x.cliente, 'video', x.video, 'link', x.link,
        'valor', x.valor, 'entregue_em', x.entregue_em, 'created_at', x.created_at)
        order by x.entregue_em desc, x.created_at desc)
      from public.editora_entregas x where x.editora_id = e.id), '[]'::jsonb),
    'pedidos', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'cliente', p.cliente, 'titulo', p.titulo, 'briefing', p.briefing,
        'material_link', p.material_link, 'prazo', p.prazo, 'status', p.status,
        'entrega_link', p.entrega_link, 'criado_por_nome', p.criado_por_nome,
        'created_at', p.created_at, 'entregue_em', p.entregue_em,
        'alteracao_pedido', p.alteracao_pedido, 'alteracao_em', p.alteracao_em, 'alteracao_n', p.alteracao_n, 'alteracao_por', p.alteracao_por,
        'pergunta', p.pergunta, 'pergunta_mes', p.pergunta_mes, 'resposta', p.resposta, 'respondido_em', p.respondido_em)
        order by (p.status = 'entregue'), (p.alteracao_em is null), p.prazo nulls last, p.created_at)
      from public.editora_pedidos p
      where p.editora_id = e.id and (p.status <> 'entregue' or p.entregue_em > now() - interval '60 days')), '[]'::jsonb)
  );
end;
$$;

-- a editora responde a pergunta do pedido (pode mudar a resposta depois)
create or replace function public.editora_pedido_responder(p_token text, p_id uuid, p_resposta text) returns void
language plpgsql security definer set search_path = public as $$
declare
  e public.editoras;
  p public.editora_pedidos;
  r text := trim(coalesce(p_resposta, ''));
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  mes date;
  dia date;
begin
  e := public._editora(p_token);
  select * into p from public.editora_pedidos where id = p_id and editora_id = e.id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if p.pergunta = '' then raise exception 'Este pedido não tem pergunta.'; end if;

  if p.pergunta_mes then
    if r !~ '^\d{4}-\d{2}$' then raise exception 'Escolha o mês.'; end if;
    mes := to_date(r || '-01', 'YYYY-MM-DD');
    if mes > date_trunc('month', hoje)::date or mes < (date_trunc('month', hoje) - interval '3 months')::date then
      raise exception 'Escolha um dos meses da lista.';
    end if;
    -- mês atual: entra hoje; mês anterior (já pago): último dia daquele mês, fora da conta deste mês
    dia := case when mes = date_trunc('month', hoje)::date then hoje
                else (mes + interval '1 month' - interval '1 day')::date end;
    if p.entrega_id is not null then
      update public.editora_entregas set entregue_em = dia where id = p.entrega_id;
    end if;
  else
    if r = '' then raise exception 'Escreva a resposta.'; end if;
    r := left(r, 2000);
  end if;

  update public.editora_pedidos set resposta = r, respondido_em = now(), updated_at = now() where id = p.id;
end;
$$;

revoke all on function public.editora_pedido_responder(text, uuid, text) from public;
grant execute on function public.editora_pedido_responder(text, uuid, text) to anon, authenticated;
