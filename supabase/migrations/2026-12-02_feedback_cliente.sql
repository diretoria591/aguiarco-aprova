-- Aguiar&Co Aprova · feedback do cliente sobre o calendário e a estratégia
-- No fim da área de aprovação (quando não há mais nada para aprovar), o cliente pode deixar um recado
-- para a equipe. O recado aparece no topo do Aprova de quem está envolvido com aquele cliente:
-- a dona, quem revisa (aba Alterações), a estrategista, quem acompanha as entregas, quem agenda
-- e quem fez ou pediu alguma demanda dele nos últimos 90 dias. Pode rodar de novo.

create table if not exists public.cliente_feedbacks (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients(id) on delete cascade,
  ref_month   text not null,
  author_name text not null default '',
  body        text not null check (char_length(body) between 1 and 5000),
  -- quem recebe e quem já leu
  para        uuid[] not null default '{}',
  lido_por    uuid[] not null default '{}',
  created_at  timestamptz not null default now()
);
create index if not exists cliente_feedbacks_client on public.cliente_feedbacks (client_id, created_at desc);

alter table public.cliente_feedbacks enable row level security;
drop policy if exists "team reads cliente_feedbacks" on public.cliente_feedbacks;
create policy "team reads cliente_feedbacks" on public.cliente_feedbacks
  for select to authenticated using (public.is_team());
-- a equipe só marca como lido (pela função abaixo); ninguém edita o texto do cliente
drop policy if exists "owner deletes cliente_feedbacks" on public.cliente_feedbacks;
create policy "owner deletes cliente_feedbacks" on public.cliente_feedbacks
  for delete to authenticated using (public.is_owner());

/** Quem está envolvido com o cliente agora. */
create or replace function public.cliente_envolvidos(p_client uuid)
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x) filter (where x is not null), '{}') from (
    select id as x from profiles where owner or does_scheduling or 'alteracoes' = any(coalesce(sections, '{}'))
    union all select strategist_id from clients where id = p_client
    union all select delivery_supervisor_id from clients where id = p_client
    union all select unnest(array[profile_id, created_by]) from design_pedidos where client_id = p_client and created_at > now() - interval '90 days'
    union all select unnest(array[profile_id, created_by]) from roteiro_pedidos where client_id = p_client and created_at > now() - interval '90 days'
    union all select unnest(array[profile_id, created_by]) from planejamentos where client_id = p_client and created_at > now() - interval '90 days'
    union all select unnest(array[profile_id, created_by]) from perfil_pedidos where client_id = p_client and created_at > now() - interval '90 days'
    union all select a.created_by from alteracoes a where a.client_id = p_client and a.created_at > now() - interval '90 days'
    union all select e.profile_id from alteracao_etapas e join alteracoes a on a.id = e.alteracao_id
      where a.client_id = p_client and a.created_at > now() - interval '90 days'
  ) t
  where exists (select 1 from profiles p where p.id = t.x);
$$;

/** Cliente manda o feedback pelo link (valida o token, como as outras funções portal_*). */
create or replace function public.portal_feedback(p_token text, p_name text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare c public.clients; who text := public._clean_name(p_name);
        txt text := left(btrim(coalesce(p_body, '')), 5000);
begin
  if txt = '' then
    raise exception 'Escreva seu feedback.' using errcode = '22023';
  end if;
  c := public._portal_client(p_token);
  -- no máximo 10 por dia por cliente (evita envio repetido)
  if (select count(*) from cliente_feedbacks where client_id = c.id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Recebemos muitos recados hoje. Fale com a equipe pelo WhatsApp.' using errcode = '22023';
  end if;
  insert into public.cliente_feedbacks (client_id, ref_month, author_name, body, para)
  values (c.id, to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM'), who, txt, public.cliente_envolvidos(c.id));
  insert into public.activity_logs (client_id, type, actor, action_text)
  values (c.id, 'feedback_cliente', who, 'Deixou um feedback sobre o calendário e a estratégia');
end $$;
grant execute on function public.portal_feedback(text, text, text) to anon, authenticated;

/** Pessoa da equipe marca como lido. */
create or replace function public.feedback_lido(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update cliente_feedbacks set lido_por = array_append(lido_por, auth.uid())
   where id = p_id and public.is_team() and not (auth.uid() = any(lido_por));
$$;
grant execute on function public.feedback_lido(uuid) to authenticated;
