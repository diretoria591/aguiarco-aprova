-- Toda arte de calendário nova já nasce com o aviso de fotos no topo das observações.
create or replace function public.design_aviso_fotos() returns trigger language plpgsql as $$
begin
  if new.nome ilike '%calend%' and coalesce(new.observacoes,'') not like '%ATENÇÃO ÀS FOTOS%' then
    new.observacoes := '🔴 ATENÇÃO ÀS FOTOS: recebemos feedbacks de clientes preocupados com a REPETIÇÃO de fotos. A maioria dos ajustes volta por causa das imagens. Por isso:
• Diversifique: não repita fotos que já foram usadas em posts anteriores.
• NÃO use banco de imagens. Os clientes reconhecem (ex.: a Valéria sabe quais fotos são de banco de imagens).
• Procure fotos NOVAS: olhe bem o Drive do cliente e veja o que chegou de novo.
• Olhe também o grupo do cliente no WhatsApp: muitas vezes eles mandam fotos por lá.
• Se não tiver foto nova suficiente, avise a Kim ou o João antes de entregar.

' || coalesce(new.observacoes,'');
  end if;
  return new;
end $$;
drop trigger if exists design_aviso_fotos on public.design_pedidos;
create trigger design_aviso_fotos before insert on public.design_pedidos for each row execute function public.design_aviso_fotos();
