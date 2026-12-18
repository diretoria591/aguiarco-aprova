-- Reuniões: dia em que o item foi concluído (a Kim escolhe ao marcar "Concluído").
alter table public.reuniao_rascunhos add column if not exists concluido_em date;
