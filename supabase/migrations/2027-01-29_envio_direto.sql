-- Cliente em que a própria equipe (quem faz) envia para o cliente aprovar: ao concluir, o Aprova lembra de enviar.
alter table public.clients add column if not exists envio_direto boolean not null default false;
