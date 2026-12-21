-- Aba Clientes limitada a alguns clientes (ex.: a Renata cadastra conteúdos só da Suzane).
-- Vazio ou nulo = todos os clientes.
alter table public.profiles add column if not exists clientes_so uuid[];
