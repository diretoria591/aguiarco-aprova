-- Recesso: a equipe para de 01/01 a 07/01 (volta sexta, 08/01); para o cliente, até 11/01.
-- Repost e destaques (aparecem para o cliente) voltam dia 12/01; a revisão dos perfis (interna) já vale na segunda, 11/01.
alter table public.rotinas add column if not exists pausa_ini date;
alter table public.rotinas add column if not exists pausa_fim date;
update public.rotinas set pausa_ini = '2027-01-01', pausa_fim = '2027-01-11' where tipo in ('repost', 'destaques');
update public.rotinas set pausa_ini = '2027-01-01', pausa_fim = '2027-01-07' where tipo = 'overview';

-- revisão dos perfis da Duda: Mega Hair, Neu Professional, Bela Escala e Teresa
update public.rotinas set client_ids = '{5648d929-a24c-41b9-a64e-3a155bd9c59b,a5639591-a626-4762-adbd-fc8896d4f74f,b87bcfff-b6bb-4cda-8d7c-0b9a9daa59d4,6be60c4a-083e-4b07-92bb-45d104de75d5}'
 where tipo = 'overview' and profile_id = '2df7901e-7a02-4647-a661-f4f264f35e42';
