-- Novidades (sininho da Kim): até quando ela já viu
alter table public.profiles add column if not exists novidades_visto_em timestamptz;
-- Reunião com o cliente depois do relatório pronto (Cobrar hoje → cobrar a estrategista)
alter table public.relatorios add column if not exists reuniao_marcada_em timestamptz;
alter table public.relatorios add column if not exists reuniao_marcada_por text;
alter table public.relatorios add column if not exists reuniao_cobrada_em timestamptz;
