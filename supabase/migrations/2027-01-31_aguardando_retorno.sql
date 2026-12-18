-- "Aguardando retorno": a demanda está parada esperando alguém (cliente, colega) responder.
-- Enquanto espera, não conta como atrasada no ranking e no desempenho; todo dia o Aprova pergunta se o retorno chegou.
do $$
declare t text;
begin
  foreach t in array array['tarefas', 'design_pedidos', 'roteiro_pedidos', 'alteracao_etapas'] loop
    execute format('alter table public.%I add column if not exists aguardando_de text', t);
    execute format('alter table public.%I add column if not exists aguardando_desde date', t);
    execute format('alter table public.%I add column if not exists aguardando_cobrado date', t);
  end loop;
end $$;
