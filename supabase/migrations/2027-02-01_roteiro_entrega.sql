-- Onde entregar o roteiro deste cliente (ex.: Teresa Mello: colar na guia do mês de um documento). Aparece na demanda e ao entregar.
alter table public.clients add column if not exists roteiro_entrega text not null default '';
