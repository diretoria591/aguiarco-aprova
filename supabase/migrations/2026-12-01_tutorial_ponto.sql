-- Aguiar&Co Aprova · tutorial do Ponto
-- Guarda quando a pessoa viu o tutorial do bate-ponto (abre sozinho no primeiro acesso de quem tem a aba Ponto).
-- Pode rodar de novo.
alter table public.profiles add column if not exists tutorial_ponto_at timestamptz;
