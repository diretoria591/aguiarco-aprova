-- Cliente liberado para receber WhatsApp antes de ligar para todos (WHATSAPP_CLIENTES=1).
alter table public.clients add column if not exists whatsapp_liberado boolean not null default false;
