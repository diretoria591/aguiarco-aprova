-- Alteração pedida pela própria equipe ANTES de o material ir para o cliente.
-- Ao cadastrar (formulário ou scanner), dá para marcar "pedir alteração para a equipe":
-- o conteúdo entra como 'interno' (o cliente não vê), segue o fluxo de Alterações
-- (1ª e, se quiser, 2ª pessoa com prazo → revisão) e o "Tudo certo" envia ao cliente.

alter table public.posts drop constraint if exists posts_status_check;
alter table public.posts add constraint posts_status_check
  check (status in ('interno', 'pending', 'adjustment_requested', 'approved', 'rejected'));

-- o que a equipe pediu para alterar e quem pediu
alter table public.posts add column if not exists internal_request text not null default '';
alter table public.posts add column if not exists internal_request_by text not null default '';

-- de onde veio o pedido: do cliente (padrão) ou da equipe antes de enviar
alter table public.alteracoes add column if not exists origem text not null default 'cliente';
alter table public.alteracoes drop constraint if exists alteracoes_origem_check;
alter table public.alteracoes add constraint alteracoes_origem_check check (origem in ('cliente', 'equipe'));

-- o cliente não vê o que ainda está com a equipe (arquivos e conversa seguem a mesma regra,
-- porque as policies deles consultam posts)
drop policy if exists "client reads own posts" on public.posts;
create policy "client reads own posts" on public.posts
  for select to anon using (client_id = public.request_client_id() and status <> 'interno');

-- e não consegue aprovar/comentar por fora
create or replace function public._portal_post(p_client uuid, p_post uuid)
returns public.posts
language plpgsql
stable
security definer
set search_path = public
as $$
declare p public.posts;
begin
  select * into p from public.posts where id = p_post and client_id = p_client and status <> 'interno';
  if not found then
    raise exception 'Conteúdo não encontrado.' using errcode = 'P0002';
  end if;
  return p;
end;
$$;
revoke all on function public._portal_post(uuid, uuid) from public, anon, authenticated;
