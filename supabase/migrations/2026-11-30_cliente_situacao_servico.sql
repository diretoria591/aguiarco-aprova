-- Aguiar&Co Aprova · Situação e serviço do cliente (lista de clientes)
-- situacao: ativo (padrão) ou pausado · servico: consultoria ou gestao (Gestão e execução), em branco até preencher.
-- Só a lista usa: os cartões do painel continuam iguais. Pode rodar de novo.
alter table public.clients add column if not exists situacao text not null default 'ativo';
alter table public.clients drop constraint if exists clients_situacao_check;
alter table public.clients add constraint clients_situacao_check check (situacao in ('ativo', 'pausado'));
alter table public.clients add column if not exists servico text;
alter table public.clients drop constraint if exists clients_servico_check;
alter table public.clients add constraint clients_servico_check check (servico is null or servico in ('consultoria', 'gestao'));
