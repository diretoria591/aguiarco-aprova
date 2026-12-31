-- Ranking a partir de jan/2027: cada demanda vale pelo tamanho (pequena, média, grande).
-- Sem valor escolhido, o Aprova deduz pelo tipo e pelo nome (ver src/lib/ranking.ts).
alter table public.tarefas add column if not exists peso text check (peso in ('pequena', 'media', 'grande'));
alter table public.design_pedidos add column if not exists peso text check (peso in ('pequena', 'media', 'grande'));
alter table public.roteiro_pedidos add column if not exists peso text check (peso in ('pequena', 'media', 'grande'));
