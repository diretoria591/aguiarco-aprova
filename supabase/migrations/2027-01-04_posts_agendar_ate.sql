-- Prazo de agendar escolhido à mão (ex.: Kim jogou o "Agendar" para amanhã). Nulo = véspera da publicação.
alter table public.posts add column if not exists agendar_ate date;
