-- tarefas: o que foi feito (escrito por quem conclui), para não usar o bate-papo como entrega
alter table public.tarefas add column if not exists resultado text not null default '';
