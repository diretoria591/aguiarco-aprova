-- Radar que se repete: ao marcar como feito, volta sozinho depois de N dias (ex.: João cobrar os vídeos do telão a cada 5 dias).
alter table public.radar add column if not exists repetir_dias int check (repetir_dias is null or repetir_dias between 1 and 90);
