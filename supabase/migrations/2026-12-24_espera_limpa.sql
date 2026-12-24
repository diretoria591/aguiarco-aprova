-- "Aguardando retorno" some sozinho quando a demanda muda de etapa:
-- foi entregue, voltou para ajuste, foi concluída ou passou para outra pessoa.
create or replace function public.limpa_espera() returns trigger language plpgsql as $$
begin
  if new.aguardando_de is not null
     and (new.status is distinct from old.status or new.profile_id is distinct from old.profile_id)
     and new.aguardando_de is not distinct from old.aguardando_de then
    new.aguardando_de := null;
    new.aguardando_desde := null;
    new.aguardando_cobrado := null;
  end if;
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['tarefas','design_pedidos','roteiro_pedidos','alteracao_etapas'] loop
    execute format('drop trigger if exists limpa_espera on public.%I', t);
    execute format('create trigger limpa_espera before update on public.%I for each row execute function public.limpa_espera()', t);
  end loop;
end $$;

-- já existentes: o selo ficou depois de a demanda ter sido entregue e voltado
set local aprova.urgente = 'on';
update public.design_pedidos set aguardando_de = null, aguardando_desde = null, aguardando_cobrado = null
where id = 'da6efc9c-3944-467f-9219-00b58153751f';
