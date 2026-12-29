-- Histórico do pedido de texto: cada ajuste pedido e cada entrega (quem, o quê, quando).
alter table public.roteiro_pedidos add column if not exists historico jsonb not null default '[]'::jsonb;
-- o último ajuste pedido (o que já existe) entra como primeiro item, sem data
update public.roteiro_pedidos set historico = jsonb_build_array(jsonb_build_object('tipo','ajuste','quem',coalesce(created_by_name,''),'texto',back_note,'em',null))
where coalesce(back_note,'') <> '' and historico = '[]'::jsonb;
