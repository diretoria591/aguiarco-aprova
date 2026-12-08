-- Rotinas: tarefas que o Aprova cria sozinho.
-- • Repost nos stories (seg a sex, 30 min antes do fim do expediente): Duda e Carol, dos clientes que cada uma agenda.
-- • Revisão dos perfis (toda segunda): João (Oper Lead, Hi Beleza, Hi Saúde, Ellen), Duda (Mega Hair, Neu Professional) e Renata (Priscila, Valéria, Viviane Neu, VN Concept).
-- • Destaques (a cada 15 dias, dia 1 e 16): Carol (Neu Professional e Mega Hair) e Duda (os demais); ao concluir, mensagem para o cliente.
create table if not exists public.rotinas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('repost', 'overview', 'destaques')),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  freq text not null check (freq in ('diaria', 'semanal', 'quinzenal')),
  dia_semana int not null default 1,
  hora text not null default '08:00' check (hora ~ '^[0-2][0-9]:[0-5][0-9]$'),
  client_ids uuid[] not null default '{}',
  por_cliente boolean not null default false,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tipo, profile_id)
);
alter table public.rotinas enable row level security;
drop policy if exists "team manages rotinas" on public.rotinas;
create policy "team manages rotinas" on public.rotinas for all to authenticated using (public.is_team()) with check (public.is_team());

alter table public.tarefas add column if not exists rotina_id uuid references public.rotinas(id) on delete set null;
alter table public.tarefas add column if not exists rotina_data date;
alter table public.tarefas add column if not exists msg_cliente text not null default '';
create unique index if not exists tarefas_rotina_uq on public.tarefas (rotina_id, rotina_data, client_id) nulls not distinct where rotina_id is not null;

insert into public.rotinas (tipo, profile_id, freq, dia_semana, hora, client_ids, por_cliente) values
  ('repost', '2df7901e-7a02-4647-a661-f4f264f35e42', 'diaria', 1, '14:30', '{}', false),
  ('repost', '729653d1-5e2a-472e-acf2-49bcda53c4b4', 'diaria', 1, '18:30', '{}', false),
  ('overview', 'b2c17413-3138-476b-a718-2633f423f5ec', 'semanal', 1, '08:00',
    '{4286f1d0-ad87-4ed4-9774-bd183f2602ce,b581d1fb-b26e-45d0-958f-b2c7f97c1c53,bcc36ee3-7df3-47c1-bd1a-43d67cb97baa,249980dc-22b8-4111-9a5b-0ce44dd66474}', false),
  ('overview', '2d347bd6-9ae2-44c3-ba02-d1126c7750d1', 'semanal', 1, '08:00',
    '{e41be97e-fe5a-40b2-b16c-3108f332f1e9,f3c0bf91-2b4d-453a-8f78-7b07d05d9a45,fe65c7e4-8d45-4fe0-8483-2c6775b282f6,82b258b2-fde5-4793-a9ad-22e143361d38}', false),
  ('overview', '2df7901e-7a02-4647-a661-f4f264f35e42', 'semanal', 1, '11:00',
    '{5648d929-a24c-41b9-a64e-3a155bd9c59b,a5639591-a626-4762-adbd-fc8896d4f74f}', false),
  ('destaques', '729653d1-5e2a-472e-acf2-49bcda53c4b4', 'quinzenal', 1, '13:00', '{}', true),
  ('destaques', '2df7901e-7a02-4647-a661-f4f264f35e42', 'quinzenal', 1, '11:00', '{}', true)
on conflict (tipo, profile_id) do nothing;
