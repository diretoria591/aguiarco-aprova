-- Aguiar&Co Aprova · Modelo do briefing por cliente
-- Rode uma vez no Supabase: SQL Editor → New query → cole tudo → Run. Pode rodar de novo.
--
-- padrao        = Briefing Estratégico de sempre (uma marca, foco em Instagram)
-- marcas_evento = Várias marcas + evento (ex.: marca pessoal + formações + congresso)
-- As perguntas de cada modelo ficam em src/lib/briefing.ts.

alter table public.clients add column if not exists briefing_modelo text not null default 'padrao';
alter table public.clients drop constraint if exists clients_briefing_modelo_check;
alter table public.clients add constraint clients_briefing_modelo_check
  check (briefing_modelo in ('padrao', 'marcas_evento'));

-- Briefing pelo link do cliente: agora também diz qual modelo mostrar
create or replace function public.briefing_get(p_token text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare c public.clients;
begin
  c := public._portal_client(p_token);
  return json_build_object(
    'name', c.name, 'contact_name', c.contact_name, 'logo_url', c.logo_url,
    'email', c.email, 'whatsapp', c.whatsapp, 'instagram', coalesce(c.instagram, ''),
    'modelo', c.briefing_modelo,
    'answers', c.briefing, 'answered_at', c.briefing_answered_at);
end;
$$;

grant execute on function public.briefing_get(text) to anon, authenticated;
