-- Aprovação interna (ex.: JAH): outra agência faz os posts e manda por e-mail; a Aguiar&Co aprova.
-- clients.aprovacao_interna: no envio, a opção "Já aprovado pela Aguiar&Co" vem marcada (menos vídeos).
-- posts.aprovado_interno: entra direto como aprovado (fila de quem agenda); o cliente só vê no link, sem aprovar.
alter table public.clients add column if not exists aprovacao_interna boolean not null default false;
alter table public.posts add column if not exists aprovado_interno boolean not null default false;

create or replace function public.team_approve_internal(p_post_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare p public.posts; who text; v_approved timestamptz;
begin
  if not public.is_editor() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  select * into p from public.posts where id = p_post_id for update;
  if not found then raise exception 'Conteúdo não encontrado.' using errcode = 'P0002'; end if;
  if p.status not in ('pending', 'adjustment_requested') then
    raise exception 'Só conteúdos aguardando aprovação podem ser aprovados assim.' using errcode = '22023';
  end if;
  who := public._team_name();
  update public.posts
     set status = 'approved', aprovado_interno = true, decided_at = now(), decided_by = 'Aguiar&Co'
   where id = p.id
  returning approved_at into v_approved;
  -- avisa quem agenda por e-mail (como na aprovação pelo link)
  insert into public.notification_outbox (post_id, client_id, channel, approved_at)
  values (p.id, p.client_id, 'email', v_approved)
  on conflict (post_id, channel, approved_at) do nothing;
  insert into public.activity_logs (client_id, post_id, type, actor, action_text)
  values (p.client_id, p.id, 'aprovado_interno', who, who || ' enviou ' || p.title || ' já aprovado pela Aguiar&Co (aprovação recebida por e-mail)');
  perform public._dispatch_notifications();
end;
$$;
revoke all on function public.team_approve_internal(uuid) from public, anon;
grant execute on function public.team_approve_internal(uuid) to authenticated;
