-- Agenda de reuniões da equipe: cada pessoa marca os dias livres para reunião; quem marca a reunião escolhe
-- quem participa e o Aprova mostra só os dias em que todos estão livres (no máximo 1 reunião por dia por pessoa).
create table if not exists public.reuniao_disponibilidade (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  dia date not null,
  created_at timestamptz not null default now(),
  primary key (profile_id, dia)
);
alter table public.reuniao_disponibilidade enable row level security;
drop policy if exists "equipe disponibilidade" on public.reuniao_disponibilidade;
create policy "equipe disponibilidade" on public.reuniao_disponibilidade for all to authenticated using (is_team()) with check (is_team());

create table if not exists public.reunioes_marcadas (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete set null,
  dia date not null,
  hora text not null default '',
  duracao_min int not null default 40,
  participantes uuid[] not null default '{}',
  assunto text not null default 'outro' check (assunto in ('planejamento', 'relatorio', 'outro')),
  ref text,
  titulo text not null default '',
  status text not null default 'marcada' check (status in ('marcada', 'cancelada')),
  criado_por uuid references public.profiles(id) on delete set null,
  criado_por_nome text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists reunioes_marcadas_dia_idx on public.reunioes_marcadas (dia) where status = 'marcada';
alter table public.reunioes_marcadas enable row level security;
drop policy if exists "equipe reunioes marcadas" on public.reunioes_marcadas;
create policy "equipe reunioes marcadas" on public.reunioes_marcadas for all to authenticated using (is_team()) with check (is_team());

-- o aviso do radar passa a apontar para a tela "Marcar reunião"
create or replace function public._texto_reuniao(p_profile uuid, p_o_que text, p_plano boolean default false)
returns text language plpgsql stable set search_path = public as $$
declare outros text;
begin
  outros := case
    when p_profile = '2df7901e-7a02-4647-a661-f4f264f35e42' then 'a **Renata** e a **Kim** (supervisora)'
    when p_profile = '2d347bd6-9ae2-44c3-ba02-d1126c7750d1' then 'a **Duda** e a **Kim** (supervisora)'
    else 'a **Renata**, a **Duda** e a **Kim** (supervisora)' end;
  return p_o_que || ' Agora marque a reunião com o cliente para apresentar.' || chr(10) || chr(10)
    || '- A reunião tem **40 minutos**. Avise o cliente da duração.' || chr(10)
    || '- Participam ' || outros || ' e, se der, a designer do cliente. Marque pela tela **Marcar reunião** do Aprova: ela mostra só os dias em que todos estão livres.' || chr(10)
    || '- No máximo **1 reunião por dia**.' || chr(10)
    || case when p_plano then '- Deixe claro para o cliente: este é o **planejamento completo do trimestre**. Não teremos outra reunião de planejamento estratégico até o próximo trimestre. Se surgir algo atípico fora do planejamento, o cliente avisa e a equipe tem **14 dias úteis** para incluir e montar a estratégia. Sem esse prazo, fazemos só um post sobre o assunto.' || chr(10) else '' end
    || chr(10)
    || 'Marcar reunião: https://aguiarco-aprova.vercel.app/dashboard/marcar-reuniao' || chr(10)
    || 'Se não marcar em 2 dias úteis, vira demanda com prazo.';
end $$;
