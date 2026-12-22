-- País do cliente: define as datas sazonais que aparecem nas demandas de roteiro e calendário.
alter table public.clients add column if not exists pais text not null default 'BR';
