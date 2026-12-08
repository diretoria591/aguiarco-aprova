-- Pedidos de edição: Kim e João pedem em Demandas → Nova demanda → "Pedir vídeo para a Letícia" e a editora vê na página
-- dela (/edicoes/<token>), marca "Editando" e entrega colando o link. Ao entregar, a edição entra
-- sozinha nas "Minhas entregas" dela (editora_entregas), com o valor do dia.

create table if not exists public.editora_pedidos (
  id uuid primary key default gen_random_uuid(),
  editora_id uuid not null references public.editoras(id) on delete cascade,
  cliente text not null,
  titulo text not null default '',
  briefing text not null default '',
  material_link text not null default '',
  prazo date,
  status text not null default 'pedido' check (status in ('pedido', 'editando', 'entregue')),
  entrega_link text not null default '',
  entrega_id uuid references public.editora_entregas(id) on delete set null,
  criado_por uuid references public.profiles(id) on delete set null,
  criado_por_nome text not null default '',
  created_at timestamptz not null default now(),
  iniciado_em timestamptz,
  entregue_em timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists editora_pedidos_editora_idx on public.editora_pedidos (editora_id, status, prazo);

alter table public.editora_pedidos enable row level security;
drop policy if exists "team manages editora_pedidos" on public.editora_pedidos;
create policy "team manages editora_pedidos" on public.editora_pedidos for all to authenticated
  using (public.is_team()) with check (public.is_team());

-- a página da editora agora também traz os pedidos (abertos + entregues nos últimos 60 dias)
create or replace function public.editora_get(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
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
        'created_at', p.created_at, 'entregue_em', p.entregue_em)
        order by (p.status = 'entregue'), p.prazo nulls last, p.created_at)
      from public.editora_pedidos p
      where p.editora_id = e.id and (p.status <> 'entregue' or p.entregue_em > now() - interval '60 days')), '[]'::jsonb)
  );
end;
$$;

-- a editora muda o status: 'editando', 'entregue' (com o link) ou volta para 'editando' (desfaz a entrega)
create or replace function public.editora_pedido_status(p_token text, p_id uuid, p_status text, p_link text)
returns void language plpgsql security definer set search_path = public as $$
declare
  e public.editoras;
  p public.editora_pedidos;
  ent uuid;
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
  else
    raise exception 'Status inválido.';
  end if;
end;
$$;

-- apagar uma entrega que veio de um pedido devolve o pedido para "Editando"
create or replace function public.editora_del(p_token text, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e public.editoras;
begin
  e := public._editora(p_token);
  delete from public.editora_entregas
   where id = p_id and editora_id = e.id and created_at > now() - interval '7 days';
  if not found then raise exception 'Esta entrega não pode mais ser apagada. Fale com a Kimberly.'; end if;
  -- o on delete set null já limpou entrega_id; o pedido que estava entregue sem entrega volta para "Editando"
  update public.editora_pedidos set status = 'editando', entregue_em = null, entrega_link = '', updated_at = now()
   where editora_id = e.id and status = 'entregue' and entrega_id is null;
end;
$$;

grant execute on function public.editora_get(text) to anon, authenticated;
grant execute on function public.editora_pedido_status(text, uuid, text, text) to anon, authenticated;
grant execute on function public.editora_del(text, uuid) to anon, authenticated;
