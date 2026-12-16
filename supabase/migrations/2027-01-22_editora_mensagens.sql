-- Bate-papo de cada pedido de edição: a editora (Letícia, pelo link dela) ↔ a equipe (Aprova).
create table if not exists public.editora_mensagens (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.editora_pedidos(id) on delete cascade,
  de text not null check (de in ('editora', 'equipe')),
  autor_id uuid references public.profiles(id) on delete set null,
  autor_nome text not null default '',
  body text not null check (length(body) between 1 and 2000),
  -- lida por quem está do outro lado (editora lê as da equipe; a equipe lê as da editora)
  lida boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists editora_mensagens_pedido_idx on public.editora_mensagens(pedido_id, created_at);
alter table public.editora_mensagens enable row level security;
drop policy if exists "team manages editora_mensagens" on public.editora_mensagens;
create policy "team manages editora_mensagens" on public.editora_mensagens for all to authenticated using (public.is_team()) with check (public.is_team());

-- a editora lê as conversas dos pedidos dela (os mesmos que aparecem na página: abertos e entregues nos últimos 60 dias)
create or replace function public.editora_chat(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.editoras;
begin
  e := public._editora(p_token);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', m.id, 'pedido_id', m.pedido_id, 'de', m.de, 'autor_nome', m.autor_nome, 'body', m.body, 'lida', m.lida, 'created_at', m.created_at)
      order by m.created_at)
    from public.editora_mensagens m join public.editora_pedidos p on p.id = m.pedido_id
    where p.editora_id = e.id and (p.status <> 'entregue' or p.entregue_em > now() - interval '60 days')), '[]'::jsonb);
end;
$$;

-- a editora manda uma mensagem num pedido dela
create or replace function public.editora_chat_enviar(p_token text, p_pedido uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare e public.editoras; b text := left(trim(coalesce(p_body, '')), 2000); novo uuid;
begin
  e := public._editora(p_token);
  if b = '' then raise exception 'Escreva a mensagem.'; end if;
  if not exists (select 1 from public.editora_pedidos where id = p_pedido and editora_id = e.id) then raise exception 'Pedido não encontrado.'; end if;
  insert into public.editora_mensagens (pedido_id, de, autor_nome, body) values (p_pedido, 'editora', e.nome, b) returning id into novo;
  return novo;
end;
$$;

-- a editora abriu a conversa: as mensagens da equipe ficam lidas
create or replace function public.editora_chat_lida(p_token text, p_pedido uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e public.editoras;
begin
  e := public._editora(p_token);
  update public.editora_mensagens m set lida = true
    from public.editora_pedidos p
    where m.pedido_id = p.id and p.id = p_pedido and p.editora_id = e.id and m.de = 'equipe' and not m.lida;
end;
$$;

revoke all on function public.editora_chat(text) from public;
revoke all on function public.editora_chat_enviar(text, uuid, text) from public;
revoke all on function public.editora_chat_lida(text, uuid) from public;
grant execute on function public.editora_chat(text) to anon, authenticated;
grant execute on function public.editora_chat_enviar(text, uuid, text) to anon, authenticated;
grant execute on function public.editora_chat_lida(text, uuid) to anon, authenticated;
