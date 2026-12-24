-- Radar: aviso da Kim em destaque no topo, com um "OK, li" só (sem "Tô ciente").
alter table public.radar add column if not exists aviso boolean not null default false;
