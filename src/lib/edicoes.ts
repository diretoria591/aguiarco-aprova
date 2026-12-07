import { createClient as createPlainClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseEnv } from './supabase/env';

export const EDICOES_TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;

export type EdicaoEntrega = {
  id: string; cliente: string; video: string; link: string;
  valor: number; entregue_em: string; created_at: string;
};
export type EdicoesData = { nome: string; valor: number; clientes: string[]; entregas: EdicaoEntrega[] };

/** Cliente anônimo: a editora só chama as funções editora_* com o token do link. */
export function edicoesSupabase(): SupabaseClient {
  const { url, anonKey } = supabaseEnv();
  return createPlainClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'ac-edicoes' },
  });
}

export const brl = (n: number) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
