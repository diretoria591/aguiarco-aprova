-- Alteração pedida para a editora (tela Alterações): quem pede confirma que o vídeo foi editado por ela e,
-- quando o sistema não sabe (o vídeo não veio de um pedido dela), ela confirma no painel: "Esse vídeo foi editado por você?".
--   autoria = ''         → não se aplica (pedido de edição normal)
--   autoria = 'pendente' → ela ainda precisa responder (os botões de editar/entregar ficam bloqueados)
--   autoria = 'ok'       → editado por ela (alteração não conta como edição nova)
-- Se ela responde "Não", o pedido sai do painel dela, o post volta para "Para encaminhar" com o aviso
-- e quem pediu recebe a demanda para escolher outra pessoa.
alter table public.editora_pedidos add column if not exists autoria text not null default '';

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
        'pergunta', p.pergunta, 'pergunta_mes', p.pergunta_mes, 'resposta', p.resposta, 'respondido_em', p.respondido_em,
        'autoria', p.autoria)
        order by (p.status = 'entregue'), (p.alteracao_em is null), p.prazo nulls last, p.created_at)
      from public.editora_pedidos p
      where p.editora_id = e.id and (p.status <> 'entregue' or p.entregue_em > now() - interval '60 days')), '[]'::jsonb)
  );
end;
$$;

-- a editora responde se o vídeo foi editado por ela
create or replace function public.editora_pedido_autoria(p_token text, p_id uuid, p_sim boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  e public.editoras;
  p public.editora_pedidos;
  quem text;
  titulo_post text;
  primeiro text;
begin
  e := public._editora(p_token);
  select * into p from public.editora_pedidos where id = p_id and editora_id = e.id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if p.autoria <> 'pendente' then raise exception 'Este pedido já foi respondido.'; end if;
  if p_sim then
    update public.editora_pedidos set autoria = 'ok', updated_at = now() where id = p.id;
    return;
  end if;
  primeiro := split_part(e.nome, ' ', 1);
  select title into titulo_post from public.posts where id = p.alteracao_post_id;
  if p.alteracao_post_id is not null then
    insert into public.activity_logs (client_id, post_id, type, actor, action_text)
    values (p.client_id, p.alteracao_post_id, 'editora_nao_editou', e.nome,
            e.nome || ' disse que não editou o vídeo de ' || coalesce(titulo_post, p.titulo) || ': a alteração voltou para escolher outra pessoa');
  end if;
  if p.criado_por is not null then
    select name into quem from public.profiles where id = p.criado_por;
    perform set_config('aprova.urgente', 'on', true);
    insert into public.tarefas (profile_id, assignee_name, titulo, descricao, due_date, status, origem, client_id, created_by_name)
    values (p.criado_por, coalesce(quem, ''),
            left('Escolher outra pessoa para a alteração · ' || coalesce(titulo_post, p.titulo), 200),
            primeiro || ' disse que o vídeo de "' || coalesce(titulo_post, p.titulo) || '"' || case when p.cliente <> '' then ' (' || p.cliente || ')' else '' end
              || ' não foi editado por ela, então a alteração não ficou com ela.' || chr(10) || chr(10)
              || 'Abra Alterações → "' || coalesce(titulo_post, 'o post') || '" e escolha outra pessoa da equipe.',
            (now() at time zone 'America/Sao_Paulo')::date, 'fazendo', 'manual', p.client_id, e.nome);
  end if;
  delete from public.editora_pedidos where id = p.id;
end;
$$;
revoke all on function public.editora_pedido_autoria(text, uuid, boolean) from public;
grant execute on function public.editora_pedido_autoria(text, uuid, boolean) to anon, authenticated;

-- com a pergunta pendente, ela não começa nem entrega
create or replace function public.editora_pedido_status(p_token text, p_id uuid, p_status text, p_link text)
returns void language plpgsql security definer set search_path = public as $$
declare
  e public.editoras;
  p public.editora_pedidos;
  ent uuid;
  quem text;
  titulo_post text;
begin
  e := public._editora(p_token);
  select * into p from public.editora_pedidos where id = p_id and editora_id = e.id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if p.autoria = 'pendente' then raise exception 'Responda primeiro se este vídeo foi editado por você.'; end if;

  if p_status = 'editando' then
    if p.status = 'entregue' then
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
      update public.editora_entregas set link = left(trim(p_link), 1000) where id = p.entrega_id;
      ent := p.entrega_id;
    elsif p.alteracao_post_id is not null then
      -- alteração de post pedida pela tela de Alterações: não é edição nova, não entra nas entregas pagas
      ent := null;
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
    if p.criado_por is not null and p.alteracao_post_id is not null then
      -- alteração de um post: volta para quem pediu subir a versão nova no próprio post
      select name into quem from public.profiles where id = p.criado_por;
      select title into titulo_post from public.posts where id = p.alteracao_post_id;
      insert into public.tarefas (profile_id, assignee_name, titulo, descricao, due_date, status, origem, client_id, created_by_name, link, editora_pedido_id)
      values (p.criado_por, coalesce(quem, ''),
              left('Subir alteração da ' || split_part(e.nome, ' ', 1) || ' · ' || coalesce(titulo_post, p.titulo), 200),
              e.nome || ' fez a alteração pedida' || case when p.cliente <> '' then ' (' || p.cliente || ')' else '' end || '.' || chr(10) || chr(10)
                || 'Vídeo: ' || left(trim(p_link), 1000) || chr(10) || chr(10)
                || 'Confira o vídeo, abra Alterações → "' || coalesce(titulo_post, 'o post') || '" e clique em "Já reeditei o material" para subir a versão nova e reenviar ao cliente (ou mandar para agendar).',
              (now() at time zone 'America/Sao_Paulo')::date, 'fazendo', 'manual', p.client_id, e.nome, left(trim(p_link), 1000), p.id);
    elsif p.criado_por is not null and p.post_id is null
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
