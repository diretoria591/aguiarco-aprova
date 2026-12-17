/* Demandas de todos os tipos, do ponto de vista de quem pediu ("Demandas que eu subi"). */

export type DemandaKind = 'roteiro' | 'alteracao' | 'design' | 'planejamento' | 'perfil' | 'tarefa';
export const DEMANDA_KINDS: DemandaKind[] = ['roteiro', 'alteracao', 'design', 'planejamento', 'perfil', 'tarefa'];
export const isKind = (k: unknown): k is DemandaKind => typeof k === 'string' && (DEMANDA_KINDS as string[]).includes(k);

/** aberta: com a pessoa · conferir: entregue, falta conferir · concluida · cancelada */
export type DemandaEstado = 'aberta' | 'conferir' | 'concluida' | 'cancelada';

export type DemandaRow = {
  kind: DemandaKind;
  id: string;
  /** "Roteiro de vídeo", "Arte · Carrossel", "Perfil"… */
  tipo: string;
  title: string;
  cliente: string;
  /** quem faz ("Renata", "Duda → Brenda") */
  para: string;
  due: string | null;
  entregue: string | null;
  criado: string;
  estado: DemandaEstado;
  /** frase curta: "Com a Renata", "Entregue · falta conferir"… */
  status: string;
  late: boolean;
  /** quem está com a demanda agora (para agrupar por pessoa) */
  paraIds?: string[];
  /** quem pediu */
  pedidoPor?: string;
  /** id de quem pediu e do cliente (conversa pelo card do cliente) */
  pedidoPorId?: string | null;
  clientId?: string | null;
  /** automático: o próximo passo já foi sozinho para outra pessoa ("a arte já foi para a Carol"); não precisa pedir de novo */
  auto?: string;
};

export type Comentario = { id: string; author_id: string | null; author_name: string; body: string; created_at: string };
