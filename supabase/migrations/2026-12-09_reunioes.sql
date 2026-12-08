-- Reuniões → demandas.
-- Cada pessoa conecta o Gmail dela (só leitura). A cada 10 minutos o Aprova procura as "Anotações" do
-- Gemini (gemini-notes@google.com), lê as "Próximas etapas sugeridas" e cria rascunhos de demanda.
-- Kim e João revisam: o que aprovam vira uma Tarefa para a pessoa (novo tipo de demanda).

-- Tarefa: demanda livre (sem formato fixo), usada pelas reuniões e pelos eventos/campanhas.
create table if not exists public.tarefas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  descricao text not null default '',
  client_id uuid references public.clients(id) on delete set null,
  profile_id uuid references public.profiles(id) on delete set null,
  assignee_name text not null default '',
  due_date date,
  status text not null default 'fazendo' check (status in ('fazendo', 'concluido', 'cancelado')),
  origem text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_by_name text not null default '',
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tarefas_profile_idx on public.tarefas (profile_id, status, due_date);
alter table public.tarefas enable row level security;
drop policy if exists "team manages tarefas" on public.tarefas;
create policy "team manages tarefas" on public.tarefas for all to authenticated
  using (public.is_team()) with check (public.is_team());

-- a conversa da demanda também vale para tarefas
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.demanda_comentarios'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%kind%';
  if c is not null then execute format('alter table public.demanda_comentarios drop constraint %I', c); end if;
end $$;
alter table public.demanda_comentarios add constraint demanda_comentarios_kind_check
  check (kind in ('roteiro', 'alteracao', 'design', 'planejamento', 'perfil', 'tarefa'));

-- Gmail conectado de cada pessoa (o token fica só no servidor: sem políticas, só o service role lê)
create table if not exists public.reuniao_gmail (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  account_email text not null default '',
  refresh_token text not null,
  connected_at timestamptz not null default now(),
  last_sync_at timestamptz,
  last_error text not null default ''
);
alter table public.reuniao_gmail enable row level security;

-- quem tem o Gmail conectado (sem o token), para a tela mostrar o status
create or replace function public.reuniao_gmail_status()
returns table (profile_id uuid, account_email text, connected_at timestamptz, last_sync_at timestamptz, last_error text)
language sql stable security definer set search_path = public as $$
  select g.profile_id, g.account_email, g.connected_at, g.last_sync_at, g.last_error
    from public.reuniao_gmail g where public.is_team();
$$;
grant execute on function public.reuniao_gmail_status() to authenticated;

create or replace function public.reuniao_gmail_desconectar()
returns void language sql security definer set search_path = public as $$
  delete from public.reuniao_gmail where profile_id = auth.uid();
$$;
grant execute on function public.reuniao_gmail_desconectar() to authenticated;

-- cada e-mail de anotações lido (uma reunião só uma vez, mesmo se chegou para mais de uma pessoa)
create table if not exists public.reuniao_notas (
  id uuid primary key default gen_random_uuid(),
  chave text not null unique,
  titulo text not null default '',
  assunto text not null default '',
  resumo text not null default '',
  gmail_id text not null default '',
  lido_por uuid references public.profiles(id) on delete set null,
  recebido_em timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.reuniao_rascunhos (
  id uuid primary key default gen_random_uuid(),
  nota_id uuid not null references public.reuniao_notas(id) on delete cascade,
  ordem int not null default 0,
  nome_google text not null default '',
  titulo text not null,
  descricao text not null default '',
  profile_id uuid references public.profiles(id) on delete set null,
  client_id uuid references public.clients(id) on delete set null,
  due_date date,
  status text not null default 'pendente' check (status in ('pendente', 'aprovado', 'descartado')),
  tarefa_id uuid references public.tarefas(id) on delete set null,
  revisado_por text not null default '',
  revisado_em timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists reuniao_rascunhos_status_idx on public.reuniao_rascunhos (status, created_at desc);

-- nome que aparece nas anotações do Google → pessoa da equipe
create table if not exists public.reuniao_apelidos (
  nome text primary key,
  profile_id uuid references public.profiles(id) on delete cascade
);

alter table public.reuniao_notas enable row level security;
alter table public.reuniao_rascunhos enable row level security;
alter table public.reuniao_apelidos enable row level security;
drop policy if exists "team manages reuniao_notas" on public.reuniao_notas;
create policy "team manages reuniao_notas" on public.reuniao_notas for all to authenticated using (public.is_team()) with check (public.is_team());
drop policy if exists "team manages reuniao_rascunhos" on public.reuniao_rascunhos;
create policy "team manages reuniao_rascunhos" on public.reuniao_rascunhos for all to authenticated using (public.is_team()) with check (public.is_team());
drop policy if exists "team manages reuniao_apelidos" on public.reuniao_apelidos;
create policy "team manages reuniao_apelidos" on public.reuniao_apelidos for all to authenticated using (public.is_team()) with check (public.is_team());

revoke all on function public.reuniao_gmail_status() from public, anon;
revoke all on function public.reuniao_gmail_desconectar() from public, anon;

-- nomes que já aparecem nas anotações do Gemini
insert into public.reuniao_apelidos (nome, profile_id) values
  ('aguiar & co', 'd940e415-6a93-45ef-8f85-232e8f4bf2c4'),
  ('supervisao aguiareco', 'b2c17413-3138-476b-a718-2633f423f5ec'),
  ('renata oliveira', '2d347bd6-9ae2-44c3-ba02-d1126c7750d1')
on conflict (nome) do nothing;
