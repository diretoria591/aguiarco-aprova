import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { enviarModeloRaw, numeroWa, whatsappLigado } from './whatsapp';
import { monthName, todayYMD } from './format';

/**
 * Lembretes por WhatsApp para parceiros de fora da equipe (ex.: Patrick, Andrew), no modelo
 * "Olá, {nome}, tudo bem? Aqui é a assistente da Aguiar&Co. Passando para lembrar: {texto}. Obrigada!".
 * enviar_em = uma vez; dia_mes = todo mês. No texto, {mes_seguinte} vira o nome do mês seguinte.
 */
type Row = { id: string; nome: string; whatsapp: string; texto: string; dia_mes: number | null; enviar_em: string | null; hora: number; ultimo_envio: string | null };

const horaBrasilia = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hour12: false }).format(new Date()));

function mesSeguinte(hoje: string) {
  const [y, m] = hoje.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 1));
  return monthName(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
}

export async function enviarLembretesParceiros(admin: SupabaseClient) {
  if (!whatsappLigado()) return { enviados: 0, motivo: 'WhatsApp desligado' };
  const hoje = todayYMD();
  const dia = Number(hoje.slice(8, 10));
  const hora = horaBrasilia();
  const { data, error } = await admin.from('lembretes_parceiros').select('id, nome, whatsapp, texto, dia_mes, enviar_em, hora, ultimo_envio').eq('ativo', true);
  if (error) return { enviados: 0, erro: error.message };
  let enviados = 0;
  for (const r of (data ?? []) as Row[]) {
    const hojeE = r.enviar_em === hoje || (r.dia_mes === dia && !r.enviar_em);
    if (!hojeE || r.ultimo_envio === hoje || hora < r.hora) continue;
    const para = numeroWa(r.whatsapp);
    if (!para) continue;
    const texto = r.texto.replace(/\{mes_seguinte\}/g, mesSeguinte(hoje)).replace(/[.!\s]+$/, '');
    try {
      // o modelo próprio (aprova_lembrete_parceiro_v1) não foi aprovado pela Meta: vai no modelo de lembrete
      // já aprovado ("Lembrete do projeto Aguiar&Co: … Prazo: hoje"), com os botões Tô fazendo / Feito
      const site = (process.env.NEXT_PUBLIC_SITE_URL || 'https://aguiarco-aprova.vercel.app').replace(/\/$/, '');
      const frase = texto.charAt(0).toUpperCase() + texto.slice(1);
      const params = [r.nome, 'Aguiar&Co', frase, 'hoje', site];
      const waId = await enviarModeloRaw(para, 'tarefa_projeto', params, [`parceiro:fazendo:${r.id}`, `parceiro:feito:${r.id}`]);
      const agora = new Date().toISOString();
      await admin.from('whatsapp_envios').insert({
        chave: `parceiro:${r.id}:${hoje}`, tipo: 'lembrete_parceiro', modelo: 'aprova_lembrete_tarefa_v2', modelo_key: 'tarefa_projeto',
        para, parametros: params, status: 'enviado', wa_id: waId, enviado_em: agora,
      }).then(() => undefined, () => undefined);
      await admin.from('lembretes_parceiros').update({ ultimo_envio: hoje, ultimo_erro: null, ...(r.enviar_em ? { ativo: false } : {}) }).eq('id', r.id);
      enviados++;
    } catch (e) {
      await admin.from('lembretes_parceiros').update({ ultimo_erro: String(e instanceof Error ? e.message : e).slice(0, 500) }).eq('id', r.id);
    }
  }
  return { enviados };
}
