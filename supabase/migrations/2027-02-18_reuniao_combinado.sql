-- Reunião marcada fora dos dias livres: recado de quem marcou dizendo com quem já confirmou (equipe e cliente).
alter table public.reunioes_marcadas add column if not exists combinado text;
