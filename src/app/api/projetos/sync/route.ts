import { radarViraDemanda } from '@/lib/radar-demanda';
import { enviarLembretesParceiros } from '@/lib/lembretes-parceiros';
import { timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { googleConfigured, syncAll } from '@/lib/gmail';
import { syncReunioes } from '@/lib/reunioes-server';
import { syncBoletos } from '@/lib/boletos-server';
import { gerarAutomaticas } from '@/lib/automaticas-server';
import { gerarRotinas } from '@/lib/rotinas-server';
import { avisarSemanaCheia } from '@/lib/semana-cheia';
import { completarPosts } from '@/lib/completar-posts';
import { fecharRanking } from '@/lib/ranking-server';
import { gerarReprovados } from '@/lib/reprovados-server';
import { enviarResumos, lembrarMensagens } from '@/lib/resumo-server';
import { dispararWhatsapp, garantirRotinas, vencerEsperas } from '@/lib/whatsapp-disparos';
import { dispararAgenda, sincronizarAgenda } from '@/lib/agenda-clientes';
import { penalizarRadar } from '@/lib/radar-penalidade';

export const dynamic = 'force-dynamic';
// os sazonais leem a pasta do Drive inteira (algumas centenas de subpastas)
export const maxDuration = 300;

function authorized(req: NextRequest) {
  const expected = process.env.NOTIFY_WEBHOOK_SECRET ?? '';
  const got = req.headers.get('x-notify-secret') ?? '';
  if (expected.length < 16 || got.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

/** Chamado pelo Supabase (pg_cron, a cada 10 min): lê os e-mails novos dos projetos e as anotações de reunião do Gemini. */
export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY não configurada.' }, { status: 500 });
  // demandas automáticas do mês (calendários e roteiros), no dia em que o ciclo começa
  const automaticas = await gerarAutomaticas(admin).catch((e) => String(e));
  // rotinas: repost diário, revisão semanal dos perfis e destaques a cada 15 dias
  const rotinas = await gerarRotinas(admin).catch((e) => String(e));
  // quarta-feira: avisa quem tem a semana que vem cheia, para adiantar
  const semanaCheia = await avisarSemanaCheia(admin).catch((e) => String(e));
  // sexta-feira: cliente com menos posts no mês do que o contrato → demanda para completar
  const completar = await completarPosts(admin).catch((e) => String(e));
  // dia 5: fecha o ranking do mês anterior e avisa a ganhadora
  const ranking = await fecharRanking(admin).catch((e) => String(e));
  // dia 3: cada estrategista recebe os conteúdos que os clientes dela reprovaram no mês anterior
  const reprovados = await gerarReprovados(admin).catch((e) => String(e));
  // resumo do dia (um e-mail por pessoa, no começo do expediente) e lembrete de mensagem sem resposta há 2h
  const resumos = await enviarResumos(admin).catch((e) => String(e));
  const mensagens = await lembrarMensagens(admin).catch((e) => String(e));
  // ranking: aviso do radar parado no dia útil anterior → −5 pontos (a partir de jan/2027)
  const radar = await penalizarRadar(admin).catch((e) => String(e));
  // aviso de cliente parado no radar (vira_demanda_dias) → vira demanda da pessoa
  const radarDemanda = await radarViraDemanda(admin).catch((e) => String(e));
  // WhatsApp do Aprova: só os avisos importantes, cada um no seu horário (ver whatsapp-disparos)
  // tarefas fixas dos projetos (ex.: as da Cintia no JAH): nascem mesmo sem ninguém abrir o projeto
  await garantirRotinas(admin).catch(() => undefined);
  // "aguardando retorno": no 3º dia útil a demanda volta sozinha, com prazo no dia
  const esperas = await vencerEsperas(admin).catch((e) => String(e));
  // agenda dos clientes (agenda compartilhada do Google): lê e manda confirmação / lembretes
  const agenda = await sincronizarAgenda(admin).catch((e) => String(e));
  const whatsapp = [...[await dispararWhatsapp(admin).catch((e) => String(e))].flat(), ...(await dispararAgenda(admin).catch((e) => [`agenda: erro ${String(e)}`]))];
  // lembretes para parceiros de fora da equipe (Patrick, Andrew…)
  whatsapp.push(JSON.stringify(await enviarLembretesParceiros(admin).catch((e) => String(e))));
  if (!googleConfigured()) return NextResponse.json({ skipped: 'GOOGLE_CLIENT_ID/SECRET não configurados.', automaticas, rotinas, semanaCheia, completar, ranking, reprovados, resumos, mensagens, whatsapp, radar, radarDemanda, agenda, esperas });
  const [result, reunioes, boletos] = await Promise.all([syncAll(admin), syncReunioes(admin).catch((e) => String(e)), syncBoletos(admin).catch((e) => String(e))]);
  return NextResponse.json({ result, reunioes, boletos, automaticas, rotinas, semanaCheia, completar, ranking, reprovados, resumos, mensagens, whatsapp, radar, radarDemanda, agenda, esperas });
}
