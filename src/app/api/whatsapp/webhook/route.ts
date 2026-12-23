import { createHmac, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { enviarTextoRaw, enviarWhatsapp, mesmoNumero, respostaAutomatica, whatsappLigado } from '@/lib/whatsapp';
import { todayYMD } from '@/lib/format';
import { respostaAgenda } from '@/lib/agenda-clientes';
import { firstName } from '@/lib/format';

export const dynamic = 'force-dynamic';

/*
 * Webhook do WhatsApp (configurado no app da Meta: URL .../api/whatsapp/webhook, campo "messages").
 * GET: verificação da Meta (WHATSAPP_VERIFY_TOKEN). POST: mensagem recebida no número do Aprova.
 * O número do Aprova não é atendido por ninguém: quem escreve recebe uma resposta automática com o WhatsApp
 * da agência (WHATSAPP_ATENDIMENTO), e a mensagem de cliente é encaminhada para a Kim. Fica registrado no histórico do cliente.
 * Variáveis no Vercel (Production): WHATSAPP_VERIFY_TOKEN e WHATSAPP_APP_SECRET. Depois de mudar, publicar de novo.
 */

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN ?? '';
  if (q.get('hub.mode') === 'subscribe' && token.length >= 8 && q.get('hub.verify_token') === token) {
    return new NextResponse(q.get('hub.challenge') ?? '', { status: 200 });
  }
  return new NextResponse('Não autorizado.', { status: 403 });
}

/** Assinatura da Meta (X-Hub-Signature-256) com o segredo do app. Sem WHATSAPP_APP_SECRET, recusa tudo. */
function assinado(raw: string, sig: string | null) {
  const secret = process.env.WHATSAPP_APP_SECRET ?? '';
  if (!secret || !sig?.startsWith('sha256=')) return false;
  const esperado = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;
  return esperado.length === sig.length && timingSafeEqual(Buffer.from(esperado), Buffer.from(sig));
}

type Msg = { id: string; from: string; type: string; text?: { body: string }; button?: { text: string; payload?: string }; interactive?: unknown; image?: { caption?: string }; audio?: unknown };
type Value = { contacts?: { wa_id: string; profile?: { name?: string } }[]; messages?: Msg[] };

const resumo = (m: Msg) =>
  m.type === 'text' ? m.text?.body ?? ''
  : m.type === 'button' ? m.button?.text ?? ''
  : m.type === 'image' ? `[foto]${m.image?.caption ? ` ${m.image.caption}` : ''}`
  : m.type === 'audio' ? '[áudio]'
  : m.type === 'video' ? '[vídeo]'
  : m.type === 'document' ? '[documento]'
  : `[${m.type}]`;

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!assinado(raw, req.headers.get('x-hub-signature-256'))) return new NextResponse('Assinatura inválida.', { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ ok: false }, { status: 500 });
  let body: { entry?: { changes?: { value?: Value }[] }[] };
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ ok: true }); }

  const values = (body.entry ?? []).flatMap((e) => (e.changes ?? []).map((c) => c.value ?? {}));
  const msgs = values.flatMap((v) => (v.messages ?? []).map((m) => ({ m, nome: v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name ?? null })));
  if (!msgs.length) return NextResponse.json({ ok: true }); // status de entrega/leitura: nada a fazer

  const [{ data: cs }, { data: ps }] = await Promise.all([
    admin.from('clients').select('id, name, whatsapp'),
    admin.from('profiles').select('id, name, nickname, whatsapp, owner'),
  ]);
  const clientes = (cs ?? []) as { id: string; name: string; whatsapp: string | null }[];
  const equipe = (ps ?? []) as { id: string; name: string; nickname: string | null; whatsapp: string | null; owner: boolean | null }[];
  const dona = equipe.find((p) => p.owner) ?? null;

  for (const { m, nome } of msgs) {
    const texto = resumo(m).slice(0, 2000);
    const cliente = clientes.find((c) => mesmoNumero(c.whatsapp, m.from)) ?? null;
    const pessoa = cliente ? null : equipe.find((p) => mesmoNumero(p.whatsapp, m.from)) ?? null;
    const { data: nova } = await admin.from('whatsapp_recebidas').insert({
      wa_msg_id: m.id, de: m.from, nome, texto, tipo: m.type, client_id: cliente?.id ?? null, profile_id: pessoa?.id ?? null,
    }).select('id').maybeSingle();
    if (!nova) continue; // a Meta reenviou a mesma mensagem

    // "Estou ciente" no aviso de e-mail sem resposta: dispensa a conversa no projeto e para de avisar
    const payload = m.type === 'button' ? m.button?.payload ?? '' : '';
    // lembrete de tarefa de projeto: "Tô fazendo" → Em andamento · "Feito" → concluída (para de lembrar)
    if (payload.startsWith('tarefa:') && pessoa) {
      const [, acao, tarefaId] = payload.split(':');
      const quem = pessoa.nickname || pessoa.name;
      const feito = acao === 'feito';
      const { data: t } = await admin.from('projeto_tarefas')
        .update(feito ? { status: 'saiu', done_at: new Date().toISOString(), done_by: `${quem} (WhatsApp)`, updated_at: new Date().toISOString() } : { status: 'andamento', updated_at: new Date().toISOString() })
        .eq('id', tarefaId).eq('owner_id', pessoa.id).in('status', ['a_fazer', 'andamento', 'travado']).select('title').maybeSingle();
      const txt = !t ? 'Essa tarefa já estava concluída ou não é mais sua. Confira no Aprova.'
        : feito ? `Boa! ✅ "${t.title}" marcada como feita. Não lembro mais dela.`
        : `Combinado! "${t.title}" está como Em andamento. Amanhã eu lembro de novo, até você tocar em "Feito".`;
      await enviarTextoRaw(m.from, txt).catch(() => undefined);
      continue;
    }
    // lembrete do repost: "Já repostei" → conclui a demanda do dia
    if (payload.startsWith('repost:feito:') && pessoa) {
      const tarefaId = payload.split(':')[2];
      const agora = new Date().toISOString();
      const { data: t } = await admin.from('tarefas').update({ status: 'concluido', delivered_at: agora, updated_at: agora, nota: 'Feito pelo WhatsApp' })
        .eq('id', tarefaId).eq('profile_id', pessoa.id).eq('status', 'fazendo').select('id').maybeSingle();
      await enviarTextoRaw(m.from, t ? 'Boa! ✅ Repost de hoje marcado como feito no Aprova.' : 'Esse repost já estava marcado como feito. Confira no Aprova se precisar.').catch(() => undefined);
      continue;
    }
    // lembrete fixo (ex.: grupo da Suzane): só registra (fica em whatsapp_recebidas) e agradece
    if (payload.startsWith('lembrete:') && pessoa) {
      const feito = payload.split(':')[1] === 'feito';
      await enviarTextoRaw(m.from, feito ? 'Boa! ✅ Anotado no Aprova.' : 'Combinado! Quando terminar, toque em "Feito".').catch(() => undefined);
      continue;
    }
    if (payload.startsWith('ciente:') && pessoa) {
      const [, projetoId, threadId] = payload.split(':');
      await admin.from('projeto_emails').update({ dismissed_at: new Date().toISOString(), dismissed_by: `${pessoa.nickname || pessoa.name} (WhatsApp)` })
        .eq('projeto_id', projetoId).eq('thread_id', threadId).eq('direction', 'in').is('dismissed_at', null);
      await enviarTextoRaw(m.from, 'Pronto! Não aviso mais sobre esse e-mail. Se chegar mensagem nova nessa conversa, eu aviso de novo.').catch(() => undefined);
      continue;
    }
    // confirmação de reunião mensal / captação (agenda dos clientes)
    if (payload.startsWith('agenda:')) { await respostaAgenda(admin, payload, m.from); continue; }
    if (pessoa) continue; // alguém da equipe respondendo um aviso: não precisa encaminhar

    // resposta automática: este número não é atendido (uma vez por dia por pessoa, para não virar conversa de robô)
    if (whatsappLigado()) {
      const { data: auto } = await admin.from('whatsapp_envios').insert({
        chave: `auto:${m.from}:${todayYMD()}`, tipo: 'resposta_automatica', modelo: 'texto', para: m.from, parametros: [], client_id: cliente?.id ?? null,
      }).select('id').maybeSingle();
      if (auto) {
        try {
          await enviarTextoRaw(m.from, respostaAutomatica());
          await admin.from('whatsapp_envios').update({ status: 'enviado' }).eq('id', auto.id);
        } catch (e) {
          await admin.from('whatsapp_envios').update({ status: 'falhou', erro: e instanceof Error ? e.message : String(e) }).eq('id', auto.id);
        }
      }
    }

    const quem = cliente?.name ?? nome ?? `+${m.from}`;
    if (cliente) {
      await admin.from('activity_logs').insert({
        client_id: cliente.id, type: 'whatsapp_recebido', actor: quem, meta: 'WhatsApp do Aprova',
        action_text: `Respondeu no WhatsApp do Aprova: “${texto.slice(0, 300)}”`,
      });
    }
    // a Kim pediu: toda mensagem de cliente no número do Aprova vai para ela
    const destino = dona?.whatsapp ? dona : null;
    if (!destino) continue;
    await enviarWhatsapp(admin, {
      chave: `resposta:${m.id}`, tipo: 'resposta', modelo: 'resposta', para: destino.whatsapp, profileId: destino.id, clientId: cliente?.id ?? null,
      params: [firstName(destino.nickname || destino.name), quem, texto.slice(0, 600)],
    });
  }
  return NextResponse.json({ ok: true });
}
