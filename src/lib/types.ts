/** interno: a equipe pediu alteração antes de enviar (o cliente ainda não vê). */
export type PostStatus = 'interno' | 'pending' | 'adjustment_requested' | 'approved' | 'rejected';
export type ClientSegment = '' | 'saude' | 'gastronomia' | 'beleza' | 'empresas' | 'marca_pessoal' | 'outra';
export type PostFormat = 'foto' | 'video' | 'reels' | 'carrossel' | 'arte' | 'stories' | 'destaque' | 'texto';

export interface Client {
  id: string;
  aviso_legal?: string | null;
  collab_ig?: string | null;
  /** aviso fixo para quem agenda os posts deste cliente (ex.: fuso, localização) */
  aviso_agendar?: string | null;
  /** outra agência faz os posts e a Aguiar&Co aprova: no envio, "Já aprovado pela Aguiar&Co" vem marcado */
  aprovacao_interna?: boolean;
  /** quem faz a demanda envia direto para o cliente aprovar */
  envio_direto?: boolean;
  /** como entregar o roteiro deste cliente (ex.: guia do mês de um documento) */
  roteiro_entrega?: string | null;
  name: string;
  logo_url: string | null;
  logo_path: string | null;
  contact_name: string;
  revision_limit?: number;
  whatsapp: string;
  email: string;
  access_token: string;
  last_accessed_at: string | null;
  created_at: string;
  instagram?: string;
  segment?: ClientSegment;
  /** Onboarding: novo → enviado → respondido (clientes de antes ficam como antigo). */
  onboarding_status?: 'novo' | 'enviado' | 'respondido' | 'antigo' | 'pontual';
  /** recorrente = mensal (onboarding, números, relatórios); pontual = avulso, sem automações. */
  client_type?: 'recorrente' | 'pontual';
  /** Estrategista responsável (pautas, relatórios e lembretes vão para ela). */
  strategist_id?: string | null;
  /** Contrato e termômetro de entregas. */
  contract_start?: string | null;
  contract_end?: string | null;
  contract_value?: string;
  contract_doc_url?: string;
  /** Contrato para assinar (Autentique): link, quando foi enviado e quando foi assinado. */
  contract_sign_url?: string | null;
  contract_sent_at?: string | null;
  contract_signed_at?: string | null;
  meta_posts_min?: number | null;
  meta_posts_max?: number | null;
  meta_videos_min?: number | null;
  meta_obs?: string;
  /** Quem acompanha as entregas (além da dona da conta). */
  delivery_supervisor_id?: string | null;
  drive_url?: string;
  welcome_sent_at?: string | null;
  briefing?: Record<string, string | string[]>;
  /** Modelo do briefing: padrao ou marcas_evento (src/lib/briefing.ts). */
  briefing_modelo?: 'padrao' | 'marcas_evento';
  briefing_answered_at?: string | null;
  briefing_doc_url?: string;
  briefing_shared_at?: string | null;
  /** Lista de clientes: ativo (padrão) ou pausado. Os cartões do painel mostram todos. */
  situacao?: 'ativo' | 'pausado';
  /** Serviço contratado: consultoria ou gestao (Gestão e execução). */
  servico?: 'consultoria' | 'gestao' | null;
}

export interface PostMedia {
  id: string;
  post_id: string;
  file_url: string;
  storage_path: string | null;
  file_type: string;
  file_name: string;
  order_index: number;
}

export interface Comment {
  id: string;
  post_id: string;
  author_name: string;
  author_role: 'agency' | 'client';
  kind: 'comment' | 'approval' | 'adjustment' | 'version' | 'rejection';
  content: string;
  version: number;
  agency_error?: boolean;
  created_at: string;
}

export interface Post {
  id: string;
  /** aprovado pela Aguiar&Co (não pelo cliente): o cliente só vê no link */
  aprovado_interno?: boolean;
  aviso?: boolean | null;
  recado_cliente?: string | null;
  client_id: string;
  title: string;
  caption: string;
  format: PostFormat;
  status: PostStatus;
  scheduled_date: string | null;
  version: number;
  sent_at: string;
  first_viewed_at: string | null;
  decided_at: string | null;
  decided_by: string | null;
  created_at: string;
  approved_at?: string | null;
  scheduled_at?: string | null;
  scheduled_by?: string | null;
  publish_at?: string | null;
  client_notified_at?: string | null;
  client_notified_by?: string | null;
  schedule_note?: string | null;
  schedule_note_updated_at?: string | null;
  schedule_note_updated_by?: string | null;
  featured_professional?: string;
  /** Alteração pedida pela equipe antes de enviar (status interno). */
  internal_request?: string;
  internal_request_by?: string;
  post_media: PostMedia[];
  comments: Comment[];
  /** versões anteriores já vistas pelo cliente (mais nova primeiro); só na área de aprovação */
  versions?: PostVersion[];
}

/** Cópia de uma versão que o cliente já viu, guardada antes de a equipe trocar o material. */
export interface PostVersion {
  post_id: string;
  version: number;
  caption: string;
  media: Pick<PostMedia, 'file_url' | 'file_type' | 'file_name' | 'order_index'>[];
  created_at: string;
}

export interface ActivityLog {
  id: string;
  client_id: string;
  post_id: string | null;
  type: string;
  actor: string;
  meta: string;
  action_text: string;
  created_at: string;
  clients?: { name: string } | null;
  posts?: { title: string } | null;
}

export type TeamRole = 'admin' | 'scheduler' | 'team';

export interface Profile {
  id: string;
  name: string;
  email: string;
  role?: TeamRole;
  /** Dona da conta. */
  owner?: boolean;
  /** Abas liberadas (null = padrão da função). */
  sections?: string[] | null;
  /** Pedidos de alteração: se a pessoa faz alterações, como aparece nos botões, o que faz e quando entrega. */
  does_changes?: boolean;
  /** Aparece em "quem escreve" nos pedidos de roteiro. */
  writes_roteiros?: boolean;
  /** faz artes (aparece em "Enviar para design" e tem a seção Design) */
  does_design?: boolean;
  /** agenda os posts aprovados (Demandas: o que agendar e em que dia; aparece no Pedido de agendamento) */
  does_scheduling?: boolean;
  /** divisão do agendamento: pega os stories, os clientes da lista e/ou o resto */
  agenda_stories?: boolean;
  agenda_resto?: boolean;
  agenda_clientes?: string[] | null;
  /** reels destes clientes vêm para esta pessoa (o resto do cliente segue a regra normal) */
  agenda_reels_clientes?: string[] | null;
  /** limite de entregas no mesmo dia (null = sem limite) */
  max_por_dia?: number | null;
  nickname?: string;
  /** WhatsApp para os avisos importantes do Aprova (demanda urgente, alterações do dia, radar…). */
  whatsapp?: string | null;
  job?: string;
  /** 1 = segunda … 5 = sexta (ninguém entrega no fim de semana). */
  delivery_days?: number[];
  delivery_hours?: string;
  created_at: string;
}

export interface Counts {
  pendente: number;
  ajustes: number;
  aprovado: number;
  reprovado: number;
}
