import { createHmac, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { enviarWhatsapp, mesmoNumero } from '@/lib/whatsapp';
import { firstName } from '@/lib/format';

export const dynamic = 'force-dynamic';

/*
 * Webhook do WhatsApp (configurado no app da Meta: URL .../api/whatsapp/webhook, campo "messages").
 * GET: verificação da Meta (WHATSAPP_VERIFY_TOKEN). POST: mensagem recebida no número do Aprova.
 * O número do Aprova não é atendido por ninguém: cada resposta de cliente é encaminhada para a
 * estrategista dele (ou para a Kim), que responde pelo WhatsApp da agência. Fica registrado no histórico do cliente.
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

type Msg = { id: string; from: string; type: string; text?: { body: string }; button?: { text: string }; interactive?: unknown; image?: { caption?: string }; audio?: unknown };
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
    admin.from('clients').select('id, name, whatsapp, strategist_id'),
    admin.from('profiles').select('id, name, nickname, whatsapp, owner'),
  ]);
  const clientes = (cs ?? []) as { id: string; name: string; whatsapp: string | null; strategist_id: string | null }[];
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
    if (pessoa) continue; // alguém da equipe respondendo um aviso: não precisa encaminhar

    const quem = cliente?.name ?? nome ?? `+${m.from}`;
    if (cliente) {
      await admin.from('activity_logs').insert({
        client_id: cliente.id, type: 'whatsapp_recebido', actor: quem, meta: 'WhatsApp do Aprova',
        action_text: `Respondeu no WhatsApp do Aprova: “${texto.slice(0, 300)}”`,
      });
    }
    const destino = equipe.find((p) => p.id === cliente?.strategist_id && p.whatsapp) ?? (dona?.whatsapp ? dona : null);
    if (!destino) continue;
    await enviarWhatsapp(admin, {
      chave: `resposta:${m.id}`, tipo: 'resposta', modelo: 'resposta', para: destino.whatsapp, profileId: destino.id, clientId: cliente?.id ?? null,
      params: [firstName(destino.nickname || destino.name), quem, texto.slice(0, 600)],
    });
  }
  return NextResponse.json({ ok: true });
}
