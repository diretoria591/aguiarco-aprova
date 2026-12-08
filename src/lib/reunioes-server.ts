import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { gmail, tokenRequest } from './gmail';
import { teamMail } from './team-mail';
import { acharCliente, acharPessoa, chaveNome, ehAnotacao, lerNota } from './reunioes';

type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[] };
type Full = { id: string; internalDate: string; payload?: Part & { headers?: { name: string; value: string }[] } };

const b64 = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
/** Texto do e-mail: a parte text/plain (ou o HTML sem as tags). */
function corpo(p: Part | undefined): string {
  if (!p) return '';
  const all: Part[] = [];
  const walk = (x: Part) => { all.push(x); (x.parts ?? []).forEach(walk); };
  walk(p);
  const plain = all.find((x) => x.mimeType === 'text/plain' && x.body?.data);
  if (plain) return b64(plain.body!.data!);
  const html = all.find((x) => x.mimeType === 'text/html' && x.body?.data);
  if (!html) return '';
  return b64(html.body!.data!)
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

/** Lê as anotações novas do Gemini no Gmail de uma pessoa e cria os rascunhos. */
async function syncConta(admin: SupabaseClient, conta: { profile_id: string; refresh_token: string; last_sync_at: string | null }, ctx: Ctx) {
  try {
    const { access_token } = await tokenRequest({ refresh_token: conta.refresh_token, grant_type: 'refresh_token' });
    const token = access_token!;
    // desde a última leitura (com 2 dias de folga) ou dos últimos 7 dias na primeira vez
    const since = conta.last_sync_at ? new Date(Date.parse(conta.last_sync_at) - 2 * 86400e3) : new Date(Date.now() - 7 * 86400e3);
    const after = `${since.getUTCFullYear()}/${since.getUTCMonth() + 1}/${since.getUTCDate()}`;
    const q = `from:gemini-notes@google.com after:${after}`;
    const list = await gmail<{ messages?: { id: string }[] }>(token, `messages?maxResults=30&q=${encodeURIComponent(q)}`);
    let novas = 0;
    for (const { id } of list.messages ?? []) {
      const m = await gmail<Full>(token, `messages/${id}?format=full`);
      const assunto = m.payload?.headers?.find((h) => h.name.toLowerCase() === 'subject')?.value ?? '';
      if (!ehAnotacao(assunto)) continue;
      // a mesma reunião chega para várias pessoas: entra uma vez só (pelo assunto, que já tem a data)
      const chave = chaveNome(assunto).slice(0, 300);
      const { data: ja } = await admin.from('reuniao_notas').select('id').eq('chave', chave).maybeSingle();
      if (ja) continue;
      const nota = lerNota(corpo(m.payload), assunto);
      const { data: nova, error } = await admin.from('reuniao_notas').insert({
        chave, titulo: nota.titulo.slice(0, 200), assunto: assunto.slice(0, 300), resumo: nota.resumo,
        gmail_id: m.id, lido_por: conta.profile_id, recebido_em: new Date(Number(m.internalDate)).toISOString(),
      }).select('id').single();
      if (error || !nova) continue;
      if (nota.etapas.length) {
        await admin.from('reuniao_rascunhos').insert(nota.etapas.map((e, i) => ({
          nota_id: nova.id, ordem: i, nome_google: e.nome.slice(0, 120), titulo: e.titulo, descricao: e.descricao,
          profile_id: acharPessoa(e.nome, ctx.apelidos, ctx.equipe),
          client_id: acharCliente(`${e.titulo} ${e.descricao} ${nota.titulo}`, ctx.clientes),
        })));
        // aviso por e-mail: quem teve a reunião e quem revisa (Kim e João)
        const para = [...new Set([conta.profile_id, ...ctx.revisores])];
        const lista = nota.etapas.slice(0, 20).map((e) => `• [${e.nome}] ${e.titulo}`).join('\n') + (nota.etapas.length > 20 ? `\n… e mais ${nota.etapas.length - 20}` : '');
        await Promise.all(para.map((pid) => teamMail(admin, pid, {
          tag: 'REUNIÃO', subject: `Sugestões de demanda após a reunião “${nota.titulo}”`,
          lead: `Segue sugestões de demanda após a reunião “${nota.titulo}”: ${nota.etapas.length} ${nota.etapas.length === 1 ? 'próxima etapa' : 'próximas etapas'} para revisar e passar para a equipe.`,
          extra: lista, button: 'Revisar sugestões', path: '/dashboard/reunioes',
          foot: 'Aprove o que vira tarefa (com quem faz e o prazo) e descarte o resto.', key: `reuniao-${nova.id}-${pid}`,
        }).catch(() => null)));
      }
      novas++;
    }
    await admin.from('reuniao_gmail').update({ last_sync_at: new Date().toISOString(), last_error: '' }).eq('profile_id', conta.profile_id);
    return { profile: conta.profile_id, novas };
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    await admin.from('reuniao_gmail').update({ last_error: msg }).eq('profile_id', conta.profile_id);
    return { profile: conta.profile_id, error: msg };
  }
}

type Ctx = { apelidos: Map<string, string>; equipe: { id: string; name: string; nickname: string | null }[]; clientes: { id: string; name: string }[]; revisores: string[] };

/** Todas as contas conectadas (ou só uma, logo depois de conectar). Usa o cliente admin (service role). */
export async function syncReunioes(admin: SupabaseClient, so?: string) {
  let q = admin.from('reuniao_gmail').select('profile_id, refresh_token, last_sync_at');
  if (so) q = q.eq('profile_id', so);
  const [{ data: contas }, { data: ap }, { data: eq }, { data: cl }] = await Promise.all([
    q, admin.from('reuniao_apelidos').select('nome, profile_id'),
    admin.from('profiles').select('id, name, nickname, owner, sections'), admin.from('clients').select('id, name'),
  ]);
  if (!contas?.length) return [];
  const ctx: Ctx = {
    apelidos: new Map(((ap ?? []) as { nome: string; profile_id: string }[]).map((a) => [chaveNome(a.nome), a.profile_id])),
    equipe: (eq ?? []) as Ctx['equipe'], clientes: (cl ?? []) as Ctx['clientes'],
    revisores: ((eq ?? []) as { id: string; owner: boolean | null; sections: string[] | null }[])
      .filter((p) => p.owner || (p.sections ?? []).includes('alteracoes')).map((p) => p.id),
  };
  const out = [];
  for (const c of contas as { profile_id: string; refresh_token: string; last_sync_at: string | null }[]) out.push(await syncConta(admin, c, ctx));
  return out;
}
