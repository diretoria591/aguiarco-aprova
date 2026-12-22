-- Vídeo da editora pedido pela Kim: o "Enviar para o cliente aprovar" só vai para o João nos clientes marcados
-- (clients.videos_joao: Espaço Hi Saúde, Espaço Hi Beleza, Oper Lead e Ellen Amadi). Nos outros (ex.: JAH), fica com a Kim.
alter table public.clients add column if not exists videos_joao boolean not null default false;
update public.clients set videos_joao = true where name in ('Espaço Hi Saude', 'ESPAÇO HI BELEZA', 'Oper Lead', 'Ellen Amadi');

create or replace function public.editora_pedido_status(p_token text, p_id uuid, p_status text, p_link text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  e public.editoras;
  p public.editora_pedidos;
  ent uuid;
  quem text;
  titulo_post text;
  para uuid;
begin
  e := public._editora(p_token);
  select * into p from public.editora_pedidos where id = p_id and editora_id = e.id for update;
  if not found or p.status = 'validar' then raise exception 'Pedido não encontrado.'; end if;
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
      -- pedido da Kim (dona): quem envia o vídeo ao cliente é o João, só nos clientes marcados (clients.videos_joao)
      para := p.criado_por;
      if exists (select 1 from public.profiles where id = p.criado_por and owner)
         and exists (select 1 from public.clients where id = p.client_id and videos_joao) then
        para := coalesce((select id from public.profiles where id = 'b2c17413-3138-476b-a718-2633f423f5ec'), p.criado_por);
      end if;
      select name into quem from public.profiles where id = para;
      insert into public.tarefas (profile_id, assignee_name, titulo, descricao, due_date, status, origem, client_id, created_by_name, acao, link, editora_pedido_id)
      values (para, coalesce(quem, ''),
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
$function$;
