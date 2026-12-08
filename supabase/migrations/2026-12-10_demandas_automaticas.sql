-- Demandas automáticas do mês: calendário de conteúdo (texto → arte) e roteiros de cada cliente.
-- Cada ciclo tem as datas: quando sobe, até quando o texto fica pronto e até quando as artes ficam prontas.
-- No dia em que o ciclo começa, o Aprova cria as demandas com os prazos espalhados pelos dias de entrega de cada pessoa.

create table if not exists public.auto_demandas (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients(id) on delete cascade,
  tipo        text not null check (tipo in ('calendario', 'roteiros')),
  profile_id  uuid references public.profiles(id) on delete set null,
  designer_id uuid references public.profiles(id) on delete set null,
  quantidade  int not null default 1 check (quantidade between 1 and 60),
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (client_id, tipo)
);

create table if not exists public.auto_ciclos (
  id          uuid primary key default gen_random_uuid(),
  ref_month   text not null check (ref_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  -- período do conteúdo (ex.: 16 a 31 de janeiro)
  periodo_ini date not null,
  periodo_fim date not null,
  -- o dia em que as demandas sobem, o último prazo do texto e o último prazo da arte
  texto_ini   date not null,
  texto_fim   date not null,
  arte_fim    date not null,
  -- meio mês = 0,5 (roteiros pela metade)
  fracao      numeric not null default 1,
  criado_em   timestamptz,
  criado_n    int not null default 0,
  created_at  timestamptz not null default now(),
  unique (ref_month, periodo_ini)
);

alter table public.auto_demandas enable row level security;
alter table public.auto_ciclos enable row level security;
drop policy if exists "team manages auto_demandas" on public.auto_demandas;
create policy "team manages auto_demandas" on public.auto_demandas for all to authenticated using (public.is_team()) with check (public.is_team());
drop policy if exists "team manages auto_ciclos" on public.auto_ciclos;
create policy "team manages auto_ciclos" on public.auto_ciclos for all to authenticated using (public.is_team()) with check (public.is_team());

alter table public.roteiro_pedidos add column if not exists auto_id uuid references public.auto_demandas(id) on delete set null;
alter table public.roteiro_pedidos add column if not exists ciclo_id uuid references public.auto_ciclos(id) on delete set null;
create unique index if not exists roteiro_pedidos_auto_ciclo_uq on public.roteiro_pedidos (auto_id, ciclo_id);

-- ciclos de janeiro (volta do recesso) e fevereiro; de março em diante o Aprova cria sozinho (dia 5 → 15 → 20)
insert into public.auto_ciclos (ref_month, periodo_ini, periodo_fim, texto_ini, texto_fim, arte_fim, fracao) values
  ('2027-01', '2027-01-16', '2027-01-31', '2027-01-08', '2027-01-12', '2027-01-13', 0.5),
  ('2027-02', '2027-02-01', '2027-02-28', '2027-01-20', '2027-01-25', '2027-01-30', 1)
on conflict (ref_month, periodo_ini) do nothing;

-- calendário de todos os clientes recorrentes ativos: Renata escreve, Brenda faz as artes
insert into public.auto_demandas (client_id, tipo, profile_id, designer_id)
select c.id, 'calendario', '2d347bd6-9ae2-44c3-ba02-d1126c7750d1', '9fe0aaa5-63c0-43d9-b378-180008f62c91'
  from public.clients c where c.client_type = 'recorrente' and c.situacao = 'ativo'
on conflict (client_id, tipo) do nothing;

-- roteiros dos clientes que gravam com a equipe (4 por mês; dá para mudar na tela)
insert into public.auto_demandas (client_id, tipo, profile_id, quantidade)
select rc.client_id, 'roteiros', '2d347bd6-9ae2-44c3-ba02-d1126c7750d1', 4 from public.roteiro_clientes rc
on conflict (client_id, tipo) do nothing;
