-- Demanda nunca vence no fim de semana: a equipe não trabalha sábado e domingo.
-- Tarefa criada (ou com prazo mudado) para sábado ou domingo vai para a segunda-feira.
-- Ex.: a editora entrega um vídeo no sábado e o "Enviar para o cliente aprovar" vence na segunda, não no sábado.
create or replace function public.tarefa_dia_util()
returns trigger language plpgsql as $$
begin
  if new.due_date is not null and extract(isodow from new.due_date) in (6, 7)
     and (tg_op = 'INSERT' or new.due_date is distinct from old.due_date) then
    new.due_date := new.due_date + (8 - extract(isodow from new.due_date))::int;
  end if;
  return new;
end;
$$;

drop trigger if exists tarefa_dia_util on public.tarefas;
create trigger tarefa_dia_util before insert or update of due_date on public.tarefas
  for each row execute function public.tarefa_dia_util();
