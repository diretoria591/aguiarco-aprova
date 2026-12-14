-- Bate-papo geral do cliente: para quem é cada mensagem (aparece no aviso "mensagens para responder" até a pessoa abrir)
alter table public.cliente_mensagens add column if not exists para_ids uuid[] not null default '{}';
create index if not exists cliente_mensagens_para_idx on public.cliente_mensagens using gin (para_ids);
