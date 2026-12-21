-- Aviso de aprovação agrupado por cliente: o app segura as aprovações por 2 min
-- (no máximo 10) e manda um e-mail só. Esta rotina confere a fila a cada 2 min
-- e só chama o app quando há aviso esperando.
create or replace function public._dispatch_if_pending()
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if exists (select 1 from notification_outbox where status in ('pending', 'failed') and attempts < 3) then
    perform public._dispatch_notifications();
  end if;
end;
$$;
revoke all on function public._dispatch_if_pending() from public, anon, authenticated;

select cron.schedule('aprovacoes-agrupadas', '*/2 * * * *', 'select public._dispatch_if_pending();');
