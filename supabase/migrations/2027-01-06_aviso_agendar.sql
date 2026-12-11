-- Aviso fixo para quem agenda os posts de um cliente (ex.: Teresa Mello mora na Inglaterra: fuso, localização, curtidas).
-- Aparece em vermelho no card da fila de agendamento e no e-mail "cliente aprovou".
alter table public.clients add column if not exists aviso_agendar text;
