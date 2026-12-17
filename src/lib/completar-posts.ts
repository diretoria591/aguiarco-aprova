import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { currentMonth, monthName, nowHM, todayYMD } from './format';
import { writerName, type DepoisDesign } from './pedidos-roteiro';
import { teamMail } from './team-mail';
import { loadEntregas } from './entregas-server';
import { soVideos } from './entregas';
import { proximoDia } from './automaticas';
import { diaSemana } from './rotinas';

/*
 * Completar posts: toda sexta-feira confere o mês atual de cada cliente (posts no Aprova + outras plataformas
 * + entregas lançadas à mão) contra a meta mínima do contrato. Se faltar, sobe uma demanda para quem faz o
 * calendário do cliente ("faltam N posts, complete"); ao entregar, as artes seguem para a designer do cliente.
 * Não sobe se ainda tem algo daquele mês em produção (calendário sendo escrito, arte com a designer ou em revisão,
 * ou entregue e ainda não subida no Aprova): isso ainda vai virar post. Na sexta seguinte confere de novo.
 */

/** Dias sem a equipe (Natal e recesso; na véspera de Natal trabalha): não sobe nada. */
const PAUSAS = [{ ini: '2026-12-25', fim: '2026-12-25' }, { ini: '2027-01-01', fim: '2027-01-10' }];
const HORA = '09:00';
const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;

const fimDoMes = (mes: string) => `${mes}-${String(new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`;

type Prof = { id: string; name: string; nickname: string | null; delivery_days: number[] | null; owner: boolean | null };

export async function completarPosts(supabase: SupabaseClient, hoje = todayYMD(), forcar = false) {
  if (!forcar && (diaSemana(hoje) !== 5 || nowHM() < HORA || PAUSAS.some((p) => hoje >= p.ini && hoje <= p.fim))) return [];
  const mes = currentMonth();
  const [{ rows }, autosRes, profsRes, pedRes] = await Promise.all([
    loadEntregas(supabase, null, mes),
    supabase.from('auto_demandas').select('client_id, profile_id, designer_id').eq('tipo', 'calendario').eq('ativo', true),
    supabase.from('profiles').select('id, name, nickname, delivery_days, owner'),
    // o que ainda está em produção para o mês (texto aberto, ou arte na esteira)
    supabase.from('roteiro_pedidos').select('id, client_id, status, depois, auto_id, nome, quantidade').eq('ref_month', mes).in('tipo', ['texto', 'copy']).neq('status', 'cancelado'),
  ]);
  const pessoas = (profsRes.data ?? []) as Prof[];
  const quem = new Map(pessoas.map((p) => [p.id, p]));
  const dono = pessoas.find((p) => p.owner);
  const cal = new Map(((autosRes.data ?? []) as { client_id: string; profile_id: string | null; designer_id: string | null }[]).map((a) => [a.client_id, a]));

  type Ped = { id: string; client_id: string; status: string; depois: DepoisDesign | null; auto_id: string | null; nome: string | null; quantidade: number | null };
  const peds = (pedRes.data ?? []) as Ped[];
  // pedidos que ainda vão virar post: texto aberto, arte na esteira ou arte ainda não subida no Aprova
  const andando = new Set(peds.filter((p) => p.status === 'fazendo' || p.status === 'revisao' || (p.depois && !p.depois.design_id)).map((p) => p.id));
  const comArte = peds.filter((p) => p.depois?.design_id && !andando.has(p.id));
  if (comArte.length) {
    const { data: ds } = await supabase.from('design_pedidos').select('pedido_id, status, post_id').in('pedido_id', comArte.map((p) => p.id));
    for (const d of (ds ?? []) as { pedido_id: string; status: string; post_id: string | null }[]) {
      if (['aguardando', 'fazendo', 'revisao'].includes(d.status) || (d.status === 'entregue' && !d.post_id)) andando.add(d.pedido_id);
    }
  }
  // calendário do mês (ou um "completar") ainda em produção: espera, ainda não dá para saber quanto falta.
  // Os outros pedidos (ex.: post de recesso) contam como posts a caminho.
  const ocupado = new Set<string>();
  const aCaminho = new Map<string, number>();
  // artes do mês pedidas direto para a designer (sem pedido de texto antes): enquanto estão sendo feitas,
  // em revisão ou entregues há pouco sem virar post, o calendário ainda está chegando → espera
  const ini = `${mes}-01`;
  const recente = new Date(Date.now() - 7 * 86400e3).toISOString();
  const { data: artes } = await supabase.from('design_pedidos').select('client_id, status, post_id, updated_at')
    .gte('publish_date', ini).lte('publish_date', fimDoMes(mes)).neq('status', 'cancelado');
  for (const d of (artes ?? []) as { client_id: string; status: string; post_id: string | null; updated_at: string }[]) {
    if (['aguardando', 'fazendo', 'revisao'].includes(d.status) || (d.status === 'entregue' && !d.post_id && d.updated_at > recente)) ocupado.add(d.client_id);
  }
  for (const p of peds) {
    if (!andando.has(p.id)) continue;
    if (p.auto_id || /completar posts|calend[aá]rio/i.test(p.nome ?? '')) ocupado.add(p.client_id);
    else aCaminho.set(p.client_id, (aCaminho.get(p.client_id) ?? 0) + Math.max(1, p.quantidade ?? 1));
  }

  const nomeMes = monthName(mes).toLowerCase();
  const fim = fimDoMes(mes);
  const out: string[] = [];
  for (const r of rows) {
    const meta = r.metaMin ?? 0;
    // contrato só de vídeos (JAH): falta de Reels não vira pedido de copy + arte de feed
    if (!meta || soVideos({ meta_posts_min: r.metaMin, meta_posts_max: r.metaMax, meta_videos_min: r.videosMin })) continue;
    const tem = r.delivered + r.inProgress + (aCaminho.get(r.id) ?? 0);
    const falta = meta - tem;
    if (falta <= 0 || ocupado.has(r.id)) continue;
    const a = cal.get(r.id);
    const w = a?.profile_id ? quem.get(a.profile_id) : null;
    if (!w) { out.push(`${r.name}: faltam ${falta}, sem quem faz o calendário`); continue; }
    const des = a?.designer_id ? quem.get(a.designer_id) : null;
    const diasW = w.delivery_days?.length ? w.delivery_days : [1, 2, 3, 4, 5];
    const texto = proximoDia(diasW, proximoDia(diasW, hoje));
    const arte = des ? (() => { const dd = des.delivery_days?.length ? des.delivery_days : [1, 2, 3, 4, 5]; return proximoDia(dd, proximoDia(dd, texto)); })() : null;
    const pessoa = writerName(w);
    const depois: DepoisDesign | null = des && arte ? {
      profile_id: des.id, designer_name: writerName(des), formatos: ['feed', 'carrossel'], publish_date: proximoDia([1, 2, 3, 4, 5, 6, 7], arte), due_date: arte, urgente: false,
      observacoes: `Fazer as artes dos ${falta} posts que faltavam de ${r.name} em ${nomeMes}. Siga as copies, os formatos e as datas do documento (link acima). Quando terminar, cole o link das artes (Canva ou Drive) e entregue para a Kim e o João conferirem.`,
      design_id: null,
    } : null;
    const briefing = [
      `⚠️ Faltam posts de ${r.name} em ${nomeMes}.`,
      `O contrato é de ${meta} posts no mês (${r.obs || 'meta do contrato'}). Hoje tem ${tem} (no Aprova, de outras plataformas e em produção). Faltam ${falta}.`,
      `Por favor, complete: crie ${falta === 1 ? 'a copy do post que falta' : `as copies dos ${falta} posts que faltam`}, com formato e data de publicação de cada um, de hoje até ${dm(fim)}. Escolha datas que ainda não têm post.`,
      'Atenção: leia o grupo com o cliente antes de escrever.',
      'Entregue só o link do documento (Google Docs).',
      depois ? `Quando você entregar, as artes vão sozinhas para a ${depois.designer_name} (prazo ${dm(arte!)}).` : '',
    ].filter(Boolean).join('\n\n');
    const row = {
      tipo: 'texto', client_id: r.id, profile_id: w.id, assignee_name: pessoa, quantidade: falta, ref_month: mes, due_date: texto, parte: 0,
      nome: `⚠️ Completar posts · ${nomeMes} (faltam ${falta})`, briefing, material: '', peer: false,
      created_by: dono?.id ?? null, created_by_name: dono?.name ?? 'Demanda automática', ...(depois ? { depois } : {}),
    };
    const { error } = await supabase.from('roteiro_pedidos').insert(row);
    if (error) { out.push(`${r.name}: ${error.message}`); continue; }
    out.push(`${r.name}: faltam ${falta} → ${pessoa}`);
    await teamMail(supabase, w.id, {
      tag: 'COMPLETAR POSTS', subject: `Faltam ${falta} posts de ${r.name} em ${nomeMes}`,
      lead: `${r.name} tem ${tem} posts em ${nomeMes} e o contrato é de ${meta}. Faltam ${falta}: crie as copies e entregue o link do documento até ${dm(texto)}.`,
      button: 'Abrir o meu quadro', path: '/dashboard/demandas',
      foot: depois ? `Ao entregar, as artes seguem para a ${depois.designer_name}.` : 'O passo a passo está na própria demanda.',
      key: `completar-${r.id}-${hoje}`,
    }).catch(() => null);
  }
  return out;
}
