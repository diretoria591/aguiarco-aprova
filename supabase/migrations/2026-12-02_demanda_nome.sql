-- Aguiar&Co Aprova · nome da demanda (opcional): quem pede dá um nome para achar fácil ("Recesso de fim de ano").
-- Quando tem nome, ele aparece no título da demanda no lugar do título automático. Pode rodar de novo.
alter table public.roteiro_pedidos add column if not exists nome text not null default '';
alter table public.design_pedidos add column if not exists nome text not null default '';
alter table public.planejamentos add column if not exists nome text not null default '';
alter table public.perfil_pedidos add column if not exists nome text not null default '';
alter table public.alteracoes add column if not exists nome text not null default '';
