alter table public.clients add column if not exists agenda_portal text;
comment on column public.clients.agenda_portal is 'Agenda de eventos que a equipe está trabalhando (mostrada na área de aprovação). 1ª linha = mês.';
