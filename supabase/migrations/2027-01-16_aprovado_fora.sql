-- Cliente aprovou fora do Aprova (WhatsApp, e-mail): quem sobe marca "Cliente já aprovou" e o conteúdo
-- entra direto como aprovado pelo cliente (fila de quem agenda), sem precisar aprovar pelo link.
create or replace function public.team_approve_client(p_post_id uuid)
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
     set status = 'approved', decided_at = now(), decided_by = 'Cliente (por WhatsApp/e-mail, registrado por ' || who || ')'
   where id = p.id
  returning approved_at into v_approved;
  insert into public.notification_outbox (post_id, client_id, channel, approved_at)
  values (p.id, p.client_id, 'email', v_approved)
  on conflict (post_id, channel, approved_at) do nothing;
  insert into public.activity_logs (client_id, post_id, type, actor, action_text)
  values (p.client_id, p.id, 'aprovado_fora', who, who || ' enviou ' || p.title || ' já aprovado pelo cliente (WhatsApp/e-mail)');
  perform public._dispatch_notifications();
end;
$$;
revoke all on function public.team_approve_client(uuid) from public, anon;
grant execute on function public.team_approve_client(uuid) to authenticated;
