-- Reuniões: rascunho que já foi feito (não vira tarefa nem é descartado).
alter table public.reuniao_rascunhos drop constraint if exists reuniao_rascunhos_status_check;
alter table public.reuniao_rascunhos add constraint reuniao_rascunhos_status_check check (status in ('pendente', 'aprovado', 'descartado', 'concluido'));
