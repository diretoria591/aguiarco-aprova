-- @ para pedir collab em todo post do cliente (ex.: Teresa Mello → @hygge_nutrition_uk)
alter table public.clients add column if not exists collab_ig text;
