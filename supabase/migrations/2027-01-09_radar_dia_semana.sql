-- Radar semanal com dia fixo (0 = domingo … 6 = sábado): ao marcar como feito, volta no próximo desse dia da semana.
alter table public.radar add column if not exists repetir_dia smallint check (repetir_dia is null or repetir_dia between 0 and 6);
