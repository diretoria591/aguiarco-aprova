-- Planejamento estratégico em duas etapas e reunião cobrada:
-- 1) tarefa "perguntas" (acao = 'perguntas_planejamento', planejamento_id): ao concluir, o planejamento
--    (status 'aguardando') vira 'fazendo' com prazo de 3 dias úteis; se a tarefa for cancelada, o planejamento também.
-- 2) planejamento entregue (ou relatório pronto, a partir dos relatórios de dez/2026): aviso no radar
--    "Marque a reunião" (ref = 'plan:<id>' / 'rel:<id>'), sem prazo.
-- 3) 2 dias úteis sem marcar: vira tarefa "Marcar a reunião" (acao = 'marcar_reuniao') com prazo no dia (pg_cron, 9h).
-- 4) Reunião marcada (planejamento com apresentação / relatório com reuniao_marcada_em): fecha o radar e a tarefa.

alter table public.planejamentos drop constraint if exists planejamentos_status_check;
alter table public.planejamentos add constraint planejamentos_status_check
  check (status in ('aguardando', 'fazendo', 'entregue', 'concluido', 'cancelado'));
alter table public.tarefas add column if not exists planejamento_id uuid references public.planejamentos(id) on delete set null;
alter table public.tarefas add column if not exists relatorio_id uuid references public.relatorios(id) on delete set null;
alter table public.radar add column if not exists ref text;
create index if not exists radar_ref_idx on public.radar (ref) where ref is not null;
create index if not exists tarefas_planejamento_idx on public.tarefas (planejamento_id) where planejamento_id is not null;

/** n dias úteis (seg a sex) depois de d. */
create or replace function public.dia_util_mais(d date, n int)
returns date language plpgsql immutable as $$
declare r date := d; i int := 0;
begin
  while i < n loop
    r := r + 1;
    if extract(isodow from r) < 6 then i := i + 1; end if;
  end loop;
  return r;
end $$;

/** Dias úteis entre a (exclusive) e b (inclusive). */
create or replace function public.dias_uteis_entre(a date, b date)
returns int language sql immutable as $$
  select count(*)::int from generate_series(a + 1, b, interval '1 day') g where extract(isodow from g) < 6
$$;

/** Texto do aviso: reunião de 40 min, bater a agenda com quem participa. */
create or replace function public._texto_reuniao(p_profile uuid, p_o_que text, p_plano boolean default false)
returns text language plpgsql stable set search_path = public as $$
declare quem text; outros text;
begin
  select coalesce(nullif(nickname, ''), split_part(name, ' ', 1)) into quem from profiles where id = p_profile;
  outros := case
    when p_profile = '2df7901e-7a02-4647-a661-f4f264f35e42' then 'a **Renata** e a **Kim** (supervisora)'
    when p_profile = '2d347bd6-9ae2-44c3-ba02-d1126c7750d1' then 'a **Duda** e a **Kim** (supervisora)'
    else 'a **Renata**, a **Duda** e a **Kim** (supervisora)' end;
  return p_o_que || ' Agora marque a reunião com o cliente para apresentar.' || chr(10) || chr(10)
    || '- A reunião tem **40 minutos**. Avise o cliente da duração.' || chr(10)
    || '- **Bata a agenda antes** de propor o horário ao cliente: participam ' || outros || ' e, se der, a designer do cliente.' || chr(10)
    || '- No máximo **1 reunião por dia**.' || chr(10)
    || case when p_plano then '- Deixe claro para o cliente: este é o **planejamento completo do trimestre**. Não teremos outra reunião de planejamento estratégico até o próximo trimestre. Se surgir algo atípico fora do planejamento, o cliente avisa e a equipe tem **14 dias úteis** para incluir e montar a estratégia. Sem esse prazo, fazemos só um post sobre o assunto.' || chr(10) else '' end
    || chr(10)
    || 'Depois de marcar, coloque a data da reunião no Aprova. Se não marcar em 2 dias úteis, vira demanda com prazo.';
end $$;

-- 1) perguntas concluídas → planejamento começa
create or replace function public.tarefa_perguntas_planejamento()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.acao is distinct from 'perguntas_planejamento' or new.planejamento_id is null or new.status = old.status then return new; end if;
  perform set_config('aprova.urgente', 'on', true);
  if new.status = 'concluido' then
    update planejamentos
       set status = 'fazendo', recebida_em = now(), updated_at = now(),
           due_date = dia_util_mais((now() at time zone 'America/Sao_Paulo')::date, 3),
           briefing = case when coalesce(new.resultado, '') <> '' then briefing || chr(10) || chr(10) || 'Respostas do cliente: ' || new.resultado else briefing end
     where id = new.planejamento_id and status = 'aguardando';
  elsif new.status = 'cancelado' then
    update planejamentos set status = 'cancelado', updated_at = now() where id = new.planejamento_id and status = 'aguardando';
  end if;
  return new;
end $$;
drop trigger if exists tarefa_perguntas_planejamento on public.tarefas;
create trigger tarefa_perguntas_planejamento after update of status on public.tarefas
  for each row execute function public.tarefa_perguntas_planejamento();

-- fecha o aviso e a tarefa de "marcar a reunião"
create or replace function public._reuniao_marcada(p_ref text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update radar set status = 'resolvido', resolvido_em = now() where ref = p_ref and status = 'aberto';
  if p_ref like 'plan:%' then
    update tarefas set status = 'concluido', delivered_at = now(), updated_at = now()
     where acao = 'marcar_reuniao' and planejamento_id = substr(p_ref, 6)::uuid and status = 'fazendo';
  else
    update tarefas set status = 'concluido', delivered_at = now(), updated_at = now()
     where acao = 'marcar_reuniao' and relatorio_id = substr(p_ref, 5)::uuid and status = 'fazendo';
  end if;
end $$;

-- 2) planejamento entregue → radar; apresentação marcada ou concluído → fecha
create or replace function public.planejamento_reuniao()
returns trigger language plpgsql security definer set search_path = public as $$
declare cli text;
begin
  if new.status = 'entregue' and old.status is distinct from 'entregue' and new.profile_id is not null and coalesce(new.apresentacao, '') = '' then
    select name into cli from clients where id = new.client_id;
    if not exists (select 1 from radar where ref = 'plan:' || new.id and status = 'aberto') then
      insert into radar (profile_id, titulo, detalhe, mostrar_em, status, created_by_name, feito_label, voltar_uteis, ref)
      values (new.profile_id, 'Marque a reunião do planejamento · ' || coalesce(cli, 'cliente'),
              _texto_reuniao(new.profile_id, 'Você entregou o planejamento estratégico de ' || coalesce(cli, 'cliente') || '.', true),
              (now() at time zone 'America/Sao_Paulo')::date, 'aberto', 'Aprova', 'Marquei a reunião', 1, 'plan:' || new.id);
    end if;
  end if;
  if (coalesce(new.apresentacao, '') <> '' and coalesce(old.apresentacao, '') = '') or (new.status in ('concluido', 'cancelado') and old.status not in ('concluido', 'cancelado')) then
    perform _reuniao_marcada('plan:' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists planejamento_reuniao on public.planejamentos;
create trigger planejamento_reuniao after update on public.planejamentos
  for each row execute function public.planejamento_reuniao();

-- relatório pronto (a partir de dez/2026) → radar da estrategista; reunião marcada → fecha
create or replace function public.relatorio_reuniao()
returns trigger language plpgsql security definer set search_path = public as $$
declare cli text; est uuid;
begin
  if new.status = 'pronto' and old.status is distinct from 'pronto' and new.ref_month >= '2026-12' and new.reuniao_marcada_em is null then
    select c.name, c.strategist_id into cli, est from clients c join profiles p on p.id = c.strategist_id and not p.owner where c.id = new.client_id;
    if est is not null and not exists (select 1 from radar where ref = 'rel:' || new.id and status = 'aberto') then
      insert into radar (profile_id, titulo, detalhe, mostrar_em, status, created_by_name, feito_label, voltar_uteis, ref)
      values (est, 'Marque a reunião do relatório · ' || cli,
              _texto_reuniao(est, 'O relatório de métricas de ' || cli || ' está pronto.'),
              (now() at time zone 'America/Sao_Paulo')::date, 'aberto', 'Aprova', 'Marquei a reunião', 1, 'rel:' || new.id);
    end if;
  end if;
  if new.reuniao_marcada_em is not null and old.reuniao_marcada_em is null then
    perform _reuniao_marcada('rel:' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists relatorio_reuniao on public.relatorios;
create trigger relatorio_reuniao after update on public.relatorios
  for each row execute function public.relatorio_reuniao();

-- 3) 2 dias úteis sem marcar → tarefa com prazo no dia
create or replace function public._cobrar_reunioes()
returns int language plpgsql security definer set search_path = public as $$
declare r record; hoje date := (now() at time zone 'America/Sao_Paulo')::date; n int := 0; nome text; cli uuid; link text;
begin
  if extract(isodow from hoje) > 5 then return 0; end if;
  perform set_config('aprova.urgente', 'on', true);
  for r in
    select * from radar
     where status = 'aberto' and (ref like 'plan:%' or ref like 'rel:%')
       and dias_uteis_entre((created_at at time zone 'America/Sao_Paulo')::date, hoje) >= 2
  loop
    if r.ref like 'plan:%' then
      if exists (select 1 from tarefas where acao = 'marcar_reuniao' and planejamento_id = substr(r.ref, 6)::uuid) then continue; end if;
      select client_id into cli from planejamentos where id = substr(r.ref, 6)::uuid;
      link := '/dashboard/demandas';
    else
      if exists (select 1 from tarefas where acao = 'marcar_reuniao' and relatorio_id = substr(r.ref, 5)::uuid) then continue; end if;
      select client_id, '/dashboard/relatorios/' || client_id || '?mes=' || ref_month into cli, link from relatorios where id = substr(r.ref, 5)::uuid;
    end if;
    select name into nome from profiles where id = r.profile_id;
    insert into tarefas (profile_id, assignee_name, titulo, descricao, due_date, status, origem, client_id, created_by_name, acao, link,
                         planejamento_id, relatorio_id)
    values (r.profile_id, coalesce(nome, ''), replace(r.titulo, 'Marque a reunião', 'Marcar a reunião'),
            'Faz 2 dias úteis e a reunião ainda não foi marcada. Marque hoje.' || chr(10) || chr(10) || r.detalhe,
            hoje, 'fazendo', 'manual', cli, 'Aprova', 'marcar_reuniao', link,
            case when r.ref like 'plan:%' then substr(r.ref, 6)::uuid end, case when r.ref like 'rel:%' then substr(r.ref, 5)::uuid end);
    n := n + 1;
  end loop;
  return n;
end $$;

select cron.unschedule('cobrar-reunioes') where exists (select 1 from cron.job where jobname = 'cobrar-reunioes');
select cron.schedule('cobrar-reunioes', '0 12 * * 1-5', 'select public._cobrar_reunioes();');
