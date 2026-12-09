-- Aviso obrigatório na legenda (ex.: Espaço Hi Saúde: procedimentos e antes e depois).
-- clients.aviso_legal: o texto do aviso (nulo = o cliente não tem aviso).
-- posts.aviso: true = a legenda leva o aviso; false = post comercial, sem aviso; nulo = posts antigos (não mexe).
alter table public.clients add column if not exists aviso_legal text;
alter table public.posts add column if not exists aviso boolean;

create or replace function public.on_post_aviso() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_aviso text;
  v_cap text;
  v_marca text;
  v_tags text;
begin
  if new.is_roteiro then return new; end if;
  select nullif(trim(aviso_legal), '') into v_aviso from clients where id = new.client_id;
  if v_aviso is null then return new; end if;

  -- post novo: por padrão leva o aviso (quem envia desmarca se for só comercial)
  if tg_op = 'INSERT' and new.aviso is null and new.format <> 'destaque' then new.aviso := true; end if;
  if new.aviso is null then return new; end if;

  v_cap := coalesce(new.caption, '');
  v_marca := left(v_aviso, 40);

  if new.aviso then
    if trim(v_cap) = '' or position(v_marca in v_cap) > 0 then return new; end if;
    -- entra antes das hashtags do fim, se houver
    v_tags := substring(v_cap from '\n\s*\n((?:\s*#[^\s#]+)+\s*)$');
    if v_tags is not null then
      new.caption := rtrim(left(v_cap, length(v_cap) - length(substring(v_cap from '(\n\s*\n(?:\s*#[^\s#]+)+\s*)$'))))
        || E'\n\n' || v_aviso || E'\n\n' || trim(v_tags);
    else
      new.caption := rtrim(v_cap) || E'\n\n' || v_aviso;
    end if;
  elsif position(v_aviso in v_cap) > 0 then
    new.caption := regexp_replace(replace(v_cap, v_aviso, ''), '\n{3,}', E'\n\n', 'g');
    new.caption := trim(both E'\n ' from new.caption);
  end if;
  return new;
end;
$$;

drop trigger if exists posts_aviso on public.posts;
create trigger posts_aviso before insert or update of caption, aviso on public.posts
  for each row execute function public.on_post_aviso();

update public.clients set aviso_legal = $aviso$Esta imagem não representa, em hipótese alguma, garantia de resultado. Cada ser humano tem características anatômicas e fisiológicas únicas

A(s) prática(s) e procedimento(s) demonstrado(s) no vídeo somente podem ser executadas por profissional capacitado e habilitado por seu respectivo conselho profissional. Vedado o uso das práticas aqui demonstradas por não habilitados

Responsável técnica: Dra. Nayla Lima – CRBM 46764
Responsável técnico: Dr. José Victor Neves e Curvo – CRM 247793$aviso$
where id = 'bcc36ee3-7df3-47c1-bd1a-43d67cb97baa';
