-- Agendamento: os reels de um cliente podem ficar com outra pessoa (ex.: Hi Saúde, reels com a Duda e o resto com a Carol).
alter table public.profiles add column if not exists agenda_reels_clientes uuid[] not null default '{}';
