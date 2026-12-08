-- Quem pode receber as demandas de alguém quando a semana dela está cheia
alter table public.profiles add column if not exists backup_id uuid references public.profiles(id) on delete set null;
update public.profiles set backup_id = '729653d1-5e2a-472e-acf2-49bcda53c4b4' where id = '9fe0aaa5-63c0-43d9-b378-180008f62c91'; -- Brenda → Carol
update public.profiles set backup_id = '2df7901e-7a02-4647-a661-f4f264f35e42' where id = '2d347bd6-9ae2-44c3-ba02-d1126c7750d1'; -- Renata → Eduarda
