-- Clientes cujos stories a equipe publica na mão, no próprio dia (um por dia).
alter table public.clients add column if not exists stories_manual boolean not null default false;
