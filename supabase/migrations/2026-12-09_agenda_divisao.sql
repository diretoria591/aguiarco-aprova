-- Divisão do agendamento entre quem agenda (Equipe → Agenda):
--   agenda_stories: recebe todos os posts de stories
--   agenda_clientes: recebe os posts desses clientes
--   agenda_resto: recebe o que não caiu em nenhuma regra acima
-- Sem nenhuma regra marcada, todo mundo que agenda vê tudo (como antes).
alter table public.profiles add column if not exists agenda_stories boolean not null default false;
alter table public.profiles add column if not exists agenda_resto boolean not null default false;
alter table public.profiles add column if not exists agenda_clientes uuid[] not null default '{}';
