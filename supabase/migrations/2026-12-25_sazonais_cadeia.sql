-- Cadeia dos sazonais do Espaço Hi: Duda entrega → Renata direciona a edição (Letícia ou Brenda) → volta para a Renata enviar ao cliente pelo Aprova.
-- • tarefas.acao: o que a tarefa faz na tela ('direcionar_edicao' = botões para pedir edição; 'enviar_cliente' = botão para enviar ao cliente aprovar)
-- • tarefas.link: o link que a tarefa carrega (documento da Duda ou vídeo editado)
-- • design_pedidos: formato 'video' (edição de vídeo pela Brenda, pelo fluxo de artes)
-- • editora_pedidos: client_id e post_id (vídeo da Letícia enviado ao cliente)
-- • Letícia entrega → abre para quem pediu a tarefa "Enviar para o cliente aprovar".
alter table public.tarefas add column if not exists acao text not null default '';
alter table public.tarefas add column if not exists link text not null default '';
alter table public.tarefas add column if not exists editora_pedido_id uuid references public.editora_pedidos(id) on delete set null;
alter table public.design_pedidos drop constraint if exists design_pedidos_formato_check;
alter table public.design_pedidos add constraint design_pedidos_formato_check check (formato in ('feed', 'carrossel', 'capa_reels', 'story', 'video'));
alter table public.editora_pedidos add column if not exists client_id uuid references public.clients(id) on delete set null;
alter table public.editora_pedidos add column if not exists post_id uuid references public.posts(id) on delete set null;

create or replace function public.editora_pedido_status(p_token text, p_id uuid, p_status text, p_link text)
returns void language plpgsql security definer set search_path = public as $$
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
      -- desfazer a entrega: tira das "Minhas entregas" (só nos 7 dias, como o apagar)
      if p.entrega_id is not null then
        delete from public.editora_entregas where id = p.entrega_id and created_at > now() - interval '7 days';
        if not found then raise exception 'Esta entrega não pode mais ser desfeita. Fale com a Kimberly.'; end if;
      end if;
      update public.editora_pedidos set status = 'editando', entrega_id = null, entregue_em = null, updated_at = now() where id = p.id;
      -- a tarefa de enviar ao cliente que ainda não foi feita sai
      update public.tarefas set status = 'cancelado', updated_at = now() where editora_pedido_id = p.id and status = 'fazendo';
    else
      update public.editora_pedidos set status = 'editando', iniciado_em = coalesce(iniciado_em, now()), updated_at = now() where id = p.id;
    end if;
  elsif p_status = 'entregue' then
    if p.status = 'entregue' then raise exception 'Este pedido já foi entregue.'; end if;
    if coalesce(trim(p_link), '') !~* '^https?://' then raise exception 'Cole o link do vídeo editado (começa com https://).'; end if;
    insert into public.editora_entregas (editora_id, cliente, video, link, valor, entregue_em)
    values (e.id, p.cliente, left(coalesce(nullif(p.titulo, ''), 'Pedido de edição'), 200), left(trim(p_link), 1000),
            e.valor_edicao, (now() at time zone 'America/Sao_Paulo')::date)
    returning id into ent;
    update public.editora_pedidos
       set status = 'entregue', entrega_link = left(trim(p_link), 1000), entrega_id = ent,
           entregue_em = now(), iniciado_em = coalesce(iniciado_em, now()), updated_at = now()
     where id = p.id;
    -- volta para quem pediu: enviar o vídeo para o cliente aprovar pelo Aprova
    if p.criado_por is not null and p.post_id is null then
      select name into quem from public.profiles where id = p.criado_por;
      insert into public.tarefas (profile_id, assignee_name, titulo, descricao, due_date, status, origem, client_id, created_by_name, acao, link, editora_pedido_id)
      values (p.criado_por, coalesce(quem, ''),
              left('Enviar para o cliente aprovar · ' || coalesce(nullif(p.titulo, ''), 'vídeo editado'), 200),
              e.nome || ' entregou o vídeo editado' || case when p.cliente <> '' then ' (' || p.cliente || ')' else '' end || '.' || chr(10) || chr(10)
                || 'Vídeo: ' || left(trim(p_link), 1000) || chr(10) || chr(10)
                || 'Confira o vídeo e clique em "Enviar para o cliente aprovar": coloque a data de publicação e a legenda (se tiver). A demanda conclui sozinha quando o material for para o cliente.',
              (now() at time zone 'America/Sao_Paulo')::date, 'fazendo', 'manual', p.client_id, e.nome, 'enviar_cliente', left(trim(p_link), 1000), p.id);
    end if;
  else
    raise exception 'Status inválido.';
  end if;
end;
$$;
