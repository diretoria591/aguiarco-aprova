-- Arte passada para outra designer continuar: aponta para a demanda nova (a original não vai mais para o cliente)
alter table design_pedidos add column if not exists passado_para uuid references design_pedidos(id) on delete set null;
