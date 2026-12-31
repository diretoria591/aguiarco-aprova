-- cor de destaque da área de aprovação (ex.: Lipedema Pro em verde, para a Suzane diferenciar do perfil pessoal)
alter table public.clients add column if not exists portal_cor text check (portal_cor ~ '^#[0-9A-Fa-f]{6}$');
