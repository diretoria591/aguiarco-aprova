import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { gmail, tokenRequest } from './gmail';
import { REMETENTES_BOLETO, lerBoleto } from './boletos';

type Part = { mimeType?: string; filename?: string; body?: { data?: string; attachmentId?: string }; parts?: Part[] };
type Full = { id: string; internalDate: string; snippet?: string; payload?: Part & { headers?: { name: string; value: string }[] } };

const b64 = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
function partes(p: Part | undefined) {
  const all: Part[] = [];
  const walk = (x: Part) => { all.push(x); (x.parts ?? []).forEach(walk); };
  if (p) walk(p);
  return all;
}
function texto(all: Part[]) {
  const plain = all.find((x) => x.mimeType === 'text/plain' && x.body?.data);
  if (plain) return b64(plain.body!.data!);
  const html = all.find((x) => x.mimeType === 'text/html' && x.body?.data);
  return html ? b64(html.body!.data!).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&') : '';
}

/** Token de acesso ao Gmail (só leitura) de quem conectou nas Reuniões. */
export async function tokenGmail(admin: SupabaseClient, profileId: string) {
  const { data } = await admin.from('reuniao_gmail').select('refresh_token').eq('profile_id', profileId).maybeSingle();
  if (!data?.refresh_token) return null;
  const { access_token } = await tokenRequest({ refresh_token: data.refresh_token as string, grant_type: 'refresh_token' });
  return access_token ?? null;
}

/** Lê os e-mails novos da contadora (últimos 60 dias) no Gmail da dona e grava os boletos. Usa o cliente admin. */
export async function syncBoletos(admin: SupabaseClient) {
  const { data: donas } = await admin.from('profiles').select('id').eq('owner', true);
  const out: { profile: string; novos?: number; error?: string }[] = [];
  for (const { id: profileId } of (donas ?? []) as { id: string }[]) {
    try {
      const token = await tokenGmail(admin, profileId);
      if (!token) continue;
      const q = `{${REMETENTES_BOLETO.map((r) => `from:${r}`).join(' ')}} newer_than:60d`;
      const list = await gmail<{ messages?: { id: string }[] }>(token, `messages?maxResults=50&q=${encodeURIComponent(q)}`);
      const ids = (list.messages ?? []).map((m) => m.id);
      if (!ids.length) { out.push({ profile: profileId, novos: 0 }); continue; }
      const { data: ja } = await admin.from('boletos').select('gmail_id').in('gmail_id', ids);
      const conhecidos = new Set(((ja ?? []) as { gmail_id: string }[]).map((x) => x.gmail_id));
      let novos = 0;
      for (const id of ids.filter((x) => !conhecidos.has(x))) {
        const m = await gmail<Full>(token, `messages/${id}?format=full`);
        const all = partes(m.payload);
        const anexos = all.filter((x) => x.filename && x.body?.attachmentId).map((x) => ({ id: x.body!.attachmentId!, nome: x.filename! }));
        const corpo = texto(all) || m.snippet || '';
        const { vencimento, valor } = lerBoleto(corpo);
        // só o que é para pagar: tem anexo ou fala de vencimento/valor
        if (!anexos.length && !vencimento && valor == null) continue;
        const h = (n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? '';
        const { error } = await admin.from('boletos').insert({
          profile_id: profileId, gmail_id: m.id, remetente: h('from').slice(0, 200), assunto: h('subject').slice(0, 300),
          resumo: corpo.replace(/\s+/g, ' ').trim().slice(0, 600), vencimento, valor, anexos,
          recebido_em: new Date(Number(m.internalDate)).toISOString(),
        });
        if (!error) novos++;
      }
      out.push({ profile: profileId, novos });
    } catch (e) {
      out.push({ profile: profileId, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
    }
  }
  return out;
}
