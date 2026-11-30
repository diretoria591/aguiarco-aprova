-- Aguiar&Co Aprova · Direcionamento de Stories
-- Novo tipo de demanda de texto ("stories"). A Renata faz o direcionamento no Google Docs, fora do Aprova,
-- e no Aprova só cola o link do Doc para entregar. Pode rodar de novo.

alter table public.roteiro_pedidos drop constraint if exists roteiro_pedidos_tipo_check;
alter table public.roteiro_pedidos add constraint roteiro_pedidos_tipo_check
  check (tipo in ('roteiro', 'copy', 'legenda', 'texto', 'stories'));

-- campos que só o direcionamento de stories usa (as outras demandas ficam em branco)
alter table public.roteiro_pedidos add column if not exists objetivo       text not null default '';
alter table public.roteiro_pedidos add column if not exists periodo_inicio date;
alter table public.roteiro_pedidos add column if not exists periodo_fim    date;
-- material de apoio e links
alter table public.roteiro_pedidos add column if not exists links          text not null default '';

alter table public.roteiro_pedidos drop constraint if exists roteiro_pedidos_periodo_check;
alter table public.roteiro_pedidos add constraint roteiro_pedidos_periodo_check
  check (periodo_inicio is null or periodo_fim is null or periodo_fim >= periodo_inicio);
