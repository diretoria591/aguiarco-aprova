import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentViewer } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { MODELOS } from '@/lib/whatsapp-modelos';

export const metadata: Metadata = { title: 'WhatsApp enviados' };
export const dynamic = 'force-dynamic';

type Envio = {
  id: string; tipo: string; modelo: string | null; modelo_key: string | null; para: string | null; parametros: unknown;
  status: string; erro: string | null; created_at: string; enviado_em: string | null;
  profiles: { name: string; nickname: string | null } | { name: string; nickname: string | null }[] | null;
  clients: { name: string } | { name: string }[] | null;
};
const one = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] : x) ?? null;
const TZ = 'America/Sao_Paulo';
const dia = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'long', day: '2-digit', month: '2-digit' }).format(new Date(iso));
const hora = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const chaveDia = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));

const STATUS: Record<string, { label: string; cor: string }> = {
  enviado: { label: 'Enviado', cor: 'var(--ok, #1f7a4d)' },
  falhou: { label: 'Falhou', cor: 'var(--danger, #b42318)' },
  adiado: { label: 'Na fila (fora do expediente)', cor: 'var(--warn, #9a6700)' },
  expirado: { label: 'Não saiu (perdeu a hora)', cor: 'var(--muted, #8a817c)' },
  enviando: { label: 'Enviando', cor: 'var(--warn, #9a6700)' },
  teste: { label: 'Teste', cor: 'var(--muted, #8a817c)' },
};

/** O texto que a pessoa recebeu: o modelo com as variáveis preenchidas. */
function textoDe(e: Envio) {
  const params = Array.isArray(e.parametros) ? (e.parametros as unknown[]).map(String) : [];
  const m = Object.values(MODELOS).find((x) => x.nome === e.modelo) ?? (e.modelo_key ? (MODELOS as Record<string, { texto: string }>)[e.modelo_key] : undefined);
  if (!m) return params.join('\n');
  return m.texto.replace(/\{\{(\d+)\}\}/g, (_, n) => params[Number(n) - 1] ?? '');
}

/** Todas as mensagens que o WhatsApp do Aprova mandou (ou tentou mandar), com o texto completo. Só a Kim. */
export default async function WhatsappEnviadosPage({ searchParams }: { searchParams: Promise<{ dias?: string; pessoa?: string; status?: string }> }) {
  const v = await currentViewer();
  if (!v) redirect('/login');
  // só a Kim (dona), na visão dela
  if (!v.real.owner || !v.view.owner) redirect('/dashboard');
  const sp = await searchParams;
  const dias = [1, 3, 7, 30].includes(Number(sp.dias)) ? Number(sp.dias) : 3;
  const supabase = await createClient();
  const desde = new Date(Date.now() - dias * 86400e3).toISOString();
  let q = supabase.from('whatsapp_envios')
    .select('id, tipo, modelo, modelo_key, para, parametros, status, erro, created_at, enviado_em, profiles(name, nickname), clients(name)')
    .gte('created_at', desde).order('created_at', { ascending: false }).limit(500);
  if (sp.pessoa) q = q.eq('profile_id', sp.pessoa);
  if (sp.status && STATUS[sp.status]) q = q.eq('status', sp.status);
  const [{ data }, { data: ps }] = await Promise.all([q, supabase.from('profiles').select('id, name').order('name')]);
  const envios = (data ?? []) as unknown as Envio[];
  const pessoas = (ps ?? []) as { id: string; name: string }[];

  const grupos: { dia: string; itens: Envio[] }[] = [];
  for (const e of envios) {
    const quando = e.enviado_em ?? e.created_at;
    const k = chaveDia(quando);
    const g = grupos.find((x) => x.dia === k);
    if (g) g.itens.push(e); else grupos.push({ dia: k, itens: [e] });
  }
  const url = (p: Record<string, string | number | undefined>) => {
    const s = new URLSearchParams();
    const all = { dias, pessoa: sp.pessoa, status: sp.status, ...p };
    for (const [k, val] of Object.entries(all)) if (val !== undefined && val !== '') s.set(k, String(val));
    return `/dashboard/whatsapp?${s.toString()}`;
  };
  const enviados = envios.filter((e) => e.status === 'enviado').length;
  const falhas = envios.filter((e) => e.status === 'falhou').length;

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="hello">
        <div><p className="eyebrow">WhatsApp do Aprova · +55 11 94665-9589</p><h1><b>WhatsApp</b> enviados</h1></div>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        {enviados} enviada{enviados === 1 ? '' : 's'}{falhas ? ` · ${falhas} com falha` : ''} {dias === 1 ? 'nas últimas 24 horas' : `nos últimos ${dias} dias`}.
        “Enviado” quer dizer que a Meta aceitou a mensagem.
      </p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {[1, 3, 7, 30].map((d) => <Link prefetch={false} key={d} href={url({ dias: d })} className={`btn sm ${d === dias ? '' : 'line'}`}>{d === 1 ? '24 horas' : `${d} dias`}</Link>)}
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Link prefetch={false} href={url({ pessoa: '' })} className={`btn sm ${!sp.pessoa ? '' : 'line'}`}>Todos</Link>
        {pessoas.map((p) => <Link prefetch={false} key={p.id} href={url({ pessoa: p.id })} className={`btn sm ${sp.pessoa === p.id ? '' : 'line'}`}>{p.name.split(' ')[0]}</Link>)}
        <Link prefetch={false} href={url({ status: sp.status === 'falhou' ? '' : 'falhou' })} className={`btn sm ${sp.status === 'falhou' ? '' : 'line'}`}>Só falhas</Link>
      </div>
      {!grupos.length && <div className="card"><p className="muted" style={{ margin: 0 }}>Nenhuma mensagem nesse período.</p></div>}
      {grupos.map((g) => (
        <section key={g.dia} style={{ display: 'grid', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 16, textTransform: 'capitalize' }}>{dia(`${g.dia}T12:00:00-03:00`)}</h2>
          {g.itens.map((e) => {
            const pf = one(e.profiles);
            const cli = one(e.clients);
            const st = STATUS[e.status] ?? { label: e.status, cor: 'inherit' };
            return (
              <article key={e.id} className="card" style={{ display: 'grid', gap: 8 }}>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
                  <b>{hora(e.enviado_em ?? e.created_at)}</b>
                  <span>para <b>{pf?.name ?? cli?.name ?? (e.tipo === 'lembrete_parceiro' && Array.isArray(e.parametros) ? `${String(e.parametros[0])} (parceiro)` : e.para) ?? '—'}</b></span>
                  <span className="small" style={{ color: st.cor, fontWeight: 600 }}>{st.label}</span>
                </div>
                <div className="small" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', background: 'var(--bg-soft, #F7F6F4)', borderRadius: 10, padding: '10px 12px' }}>{textoDe(e)}</div>
                {e.erro && <div className="small" style={{ color: 'var(--danger, #b42318)' }}>Erro: {e.erro}</div>}
              </article>
            );
          })}
        </section>
      ))}
    </div>
  );
}
