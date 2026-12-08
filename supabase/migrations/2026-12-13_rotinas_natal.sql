-- Natal: a equipe não trabalha em 24 e 25/12 (nenhuma rotina nesses dias).
alter table public.rotinas add column if not exists pausas jsonb not null default '[]';
update public.rotinas set pausas = '[{"ini": "2026-12-24", "fim": "2026-12-25"}]';
