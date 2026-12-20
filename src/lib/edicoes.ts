import { createClient as createPlainClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseEnv } from './supabase/env';

export const EDICOES_TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;

export type EdicaoEntrega = {
  id: string; cliente: string; video: string; link: string;
  valor: number; entregue_em: string; created_at: string;
  /** 'captacao' = gravação de conteúdo que ela fez (link = pasta do material); padrão: edição */
  tipo?: 'edicao' | 'captacao';
};
/** Vídeos (e captações) que a editora entregou: para a Kim/João localizarem no quadro. */
export type VideosEditora = { nome: string; itens: { id: string; cliente: string; video: string; link: string; tipo: string; entregue_em: string }[] };
export type EdicaoStatus = 'validar' | 'pedido' | 'editando' | 'entregue';
export type EdicaoPedido = {
  id: string; cliente: string; titulo: string; briefing: string; material_link: string;
  prazo: string | null; status: EdicaoStatus; entrega_link: string; criado_por_nome: string;
  created_at: string; entregue_em: string | null;
  /** alteração pedida depois da entrega (volta para a fila com a tarja) */
  alteracao_pedido?: string; alteracao_em?: string | null; alteracao_n?: number; alteracao_por?: string;
  /** pergunta para a editora responder na página dela; pergunta_mes: a resposta é o mês (YYYY-MM) do vídeo */
  pergunta?: string; pergunta_mes?: boolean; resposta?: string; respondido_em?: string | null;
  /** alteração de post: 'pendente' = ela ainda precisa confirmar que editou o vídeo; 'ok' = confirmado */
  autoria?: string;
};
export type EdicoesData = { nome: string; valor: number; valor_captacao?: number | null; envio_direto?: string[]; clientes: string[]; entregas: EdicaoEntrega[]; pedidos?: EdicaoPedido[] };

export const EDICAO_STATUS: Record<EdicaoStatus, { label: string; cls: string }> = {
  validar: { label: 'Esperando a Kim validar', cls: 'pendente' },
  pedido: { label: 'Na fila', cls: 'pendente' },
  editando: { label: 'Editando', cls: 'ajustes' },
  entregue: { label: 'Entregue', cls: 'aprovado' },
};

/** Cliente anônimo: a editora só chama as funções editora_* com o token do link. */
export function edicoesSupabase(): SupabaseClient {
  const { url, anonKey } = supabaseEnv();
  return createPlainClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'ac-edicoes' },
  });
}

export const brl = (n: number) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
