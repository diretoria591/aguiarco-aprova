-- Depois de 2027-01-04_edicao_pergunta.sql (editora_get mantém as perguntas).
-- Clientes que a editora envia direto para aprovar (ela tem contato com o cliente). Ao entregar, o link dela
-- mostra "Envie o vídeo para <cliente> aprovar" e a equipe não recebe a demanda "Enviar para o cliente aprovar".
alter table public.editoras add column if not exists envio_direto text[] not null default '{}';
update public.editoras set envio_direto = array['Manuela Hugo'] where nome ilike 'let%cia%';

create or replace function public.editora_get(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.editoras;
begin
  e := public._editora(p_token);
  return jsonb_build_object(
    'nome', e.nome,
    'valor', e.valor_edicao,
    'envio_direto', to_jsonb(coalesce(e.envio_direto, '{}')),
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

create or replace function public.editora_pedido_status(p_token text, p_id uuid, p_status text, p_link text) returns void
language plpgsql security definer set search_path = public as $$
declare
  e public.editoras;
  p public.editora_pedidos;
  ent uuid;
  quem text;
begin
  e := public._editora(p_token);
  select * into p from public.editora_pedidos where id = p_id and editora_id = e.id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;

  if p_status = 'editando' then
    if p.status = 'entregue' then
      -- alteração reentregue: a edição já estava paga, desfazer não tira a entrega
      if p.entrega_id is not null and p.alteracao_n = 0 then
        delete from public.editora_entregas where id = p.entrega_id and created_at > now() - interval '7 days';
        if not found then raise exception 'Esta entrega não pode mais ser desfeita. Fale com a Kimberly.'; end if;
        update public.editora_pedidos set entrega_id = null where id = p.id;
      end if;
      update public.editora_pedidos set status = 'editando', entregue_em = null, updated_at = now() where id = p.id;
      update public.tarefas set status = 'cancelado', updated_at = now() where editora_pedido_id = p.id and status = 'fazendo';
    else
      update public.editora_pedidos set status = 'editando', iniciado_em = coalesce(iniciado_em, now()), updated_at = now() where id = p.id;
    end if;
  elsif p_status = 'entregue' then
    if p.status = 'entregue' then raise exception 'Este pedido já foi entregue.'; end if;
    if coalesce(trim(p_link), '') !~* '^https?://' then raise exception 'Cole o link do vídeo editado (começa com https://).'; end if;
    if p.entrega_id is not null and exists (select 1 from public.editora_entregas where id = p.entrega_id) then
      -- alteração: não é edição nova, só troca o link
      update public.editora_entregas set link = left(trim(p_link), 1000) where id = p.entrega_id;
      ent := p.entrega_id;
    else
      insert into public.editora_entregas (editora_id, cliente, video, link, valor, entregue_em)
      values (e.id, p.cliente, left(coalesce(nullif(p.titulo, ''), 'Pedido de edição'), 200), left(trim(p_link), 1000),
              e.valor_edicao, (now() at time zone 'America/Sao_Paulo')::date)
      returning id into ent;
    end if;
    update public.editora_pedidos
       set status = 'entregue', entrega_link = left(trim(p_link), 1000), entrega_id = ent,
           entregue_em = now(), iniciado_em = coalesce(iniciado_em, now()), updated_at = now()
     where id = p.id;
    -- clientes que a própria editora envia para aprovar (ex.: Manuela Hugo): ninguém da equipe precisa enviar
    if p.criado_por is not null and p.post_id is null
       and not exists (select 1 from unnest(coalesce(e.envio_direto, '{}')) d where lower(trim(d)) = lower(trim(p.cliente))) then
      select name into quem from public.profiles where id = p.criado_por;
      insert into public.tarefas (profile_id, assignee_name, titulo, descricao, due_date, status, origem, client_id, created_by_name, acao, link, editora_pedido_id)
      values (p.criado_por, coalesce(quem, ''),
              left('Enviar para o cliente aprovar · ' || coalesce(nullif(p.titulo, ''), 'vídeo editado'), 200),
              e.nome || case when p.alteracao_n > 0 then ' fez a alteração pedida no vídeo' else ' entregou o vídeo editado' end
                || case when p.cliente <> '' then ' (' || p.cliente || ')' else '' end || '.' || chr(10) || chr(10)
                || 'Vídeo: ' || left(trim(p_link), 1000) || chr(10) || chr(10)
                || 'Confira o vídeo e clique em "Enviar para o cliente aprovar": coloque a data de publicação e a legenda (se tiver). A demanda conclui sozinha quando o material for para o cliente.',
              (now() at time zone 'America/Sao_Paulo')::date, 'fazendo', 'manual', p.client_id, e.nome, 'enviar_cliente', left(trim(p_link), 1000), p.id);
    end if;
  else
    raise exception 'Status inválido.';
  end if;
end;
$$;
