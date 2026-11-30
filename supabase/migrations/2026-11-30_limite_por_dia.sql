-- Aguiar&Co Aprova · Limite de demandas por dia
-- Quantas entregas cada pessoa aguenta no mesmo dia (alterações, pedidos de texto e artes somados;
-- cada pedido conta 1). Dia cheio fica bloqueado, a não ser que quem passa marque "Muito urgente".
-- Em branco = sem limite. Pode rodar de novo.
alter table public.profiles add column if not exists max_por_dia smallint check (max_por_dia is null or max_por_dia between 1 and 50);
