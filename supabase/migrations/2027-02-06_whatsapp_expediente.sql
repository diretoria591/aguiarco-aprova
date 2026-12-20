-- WhatsApp respeita o expediente de quem recebe: aviso que chega fora do horário fica "adiado"
-- e sai quando a pessoa começa a trabalhar (ou "expirado" depois de 2 dias).
alter table public.whatsapp_envios drop constraint if exists whatsapp_envios_status_check;
alter table public.whatsapp_envios add constraint whatsapp_envios_status_check
  check (status in ('enviando', 'enviado', 'falhou', 'teste', 'adiado', 'expirado'));
alter table public.whatsapp_envios add column if not exists modelo_key text;
alter table public.whatsapp_envios add column if not exists payloads jsonb not null default '[]'::jsonb;
create index if not exists whatsapp_envios_adiado_idx on public.whatsapp_envios (status) where status = 'adiado';
