-- Esteira copy → design: no pedido de texto já fica marcado quem entrega depois (a designer).
-- Quando o texto é entregue com o link do Google Doc, a arte é criada sozinha para a designer.
alter table public.roteiro_pedidos add column if not exists depois jsonb;
