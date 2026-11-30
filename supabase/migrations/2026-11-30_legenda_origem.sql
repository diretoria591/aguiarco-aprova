-- Aguiar&Co Aprova · Enviar para legenda
-- A Renata entrega um texto (link do Google Doc) e, além do design, pode pedir a legenda para outra
-- pessoa (Carol ou Eduarda). A legenda fica ligada ao texto de origem para o prazo dela ficar
-- antes do prazo da arte. Pode rodar de novo.
alter table public.roteiro_pedidos add column if not exists origem_id uuid references public.roteiro_pedidos (id) on delete set null;
create index if not exists roteiro_pedidos_origem_idx on public.roteiro_pedidos (origem_id);
