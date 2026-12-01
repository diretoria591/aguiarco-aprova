-- Aguiar&Co Aprova · quem agenda (Eduarda e Carol)
-- does_scheduling: a pessoa agenda os posts aprovados. Ela recebe em Demandas o que precisa agendar
-- (com o dia) e é quem aparece no "Pedido de agendamento". A dona muda na aba Equipe. Pode rodar de novo.
alter table public.profiles add column if not exists does_scheduling boolean not null default false;
update public.profiles set does_scheduling = true
 where (name ilike 'Eduarda%' or name ilike 'Carol%') and not does_scheduling;
