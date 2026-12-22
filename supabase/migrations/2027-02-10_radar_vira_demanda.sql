-- Radar que vira demanda: aviso marcado com vira_demanda_dias que ficou esse tanto de dias aberto vira tarefa da pessoa.
alter table public.radar add column if not exists client_id uuid references public.clients(id) on delete set null;
alter table public.radar add column if not exists vira_demanda_dias int;
alter table public.radar add column if not exists demanda_id uuid;
-- O que o cliente avisou no briefing para o mês (aparece separado do planejamento na demanda).
alter table public.planejamento_meses add column if not exists briefing text not null default '';
