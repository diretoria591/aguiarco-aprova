-- Aguiar&Co Aprova · Cor de cada cliente (nas listas de demandas)
-- Índice na paleta do Aprova (src/lib/cliente-cor.ts). Os clientes atuais recebem cores diferentes
-- entre si; cliente novo recebe a cor menos usada quando aparece numa lista. Pode rodar de novo.
alter table public.clients add column if not exists cor smallint check (cor is null or cor between 0 and 31);
with ordem as (
  select id, (row_number() over (order by created_at, name) - 1) % 14 as n from public.clients where cor is null
)
update public.clients c set cor = o.n from ordem o where c.id = o.id;
