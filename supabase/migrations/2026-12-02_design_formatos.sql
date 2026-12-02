-- Aguiar&Co Aprova · pedido de design com mais de um formato (ex.: feed + story na mesma demanda)
-- formatos: todos os tamanhos pedidos; formato continua sendo o primeiro (compatibilidade). Pode rodar de novo.
alter table public.design_pedidos add column if not exists formatos text[] not null default '{}';
update public.design_pedidos set formatos = array[formato] where cardinality(formatos) = 0;
