'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { dayLabel } from '@/lib/alteracoes';
import { diasEsperando, textoEspera, type Espera, type Esperas } from '@/lib/espera';
import { aindaSemRetorno, marcarEspera, retornoChegou } from '@/app/dashboard/espera-actions';

const Ctx = createContext<{ esperas: Esperas; today: string }>({ esperas: {}, today: '' });

/** Demandas abertas da pessoa (vem do layout): os cartões usam para o botão "Aguardando retorno". */
export function EsperaProvider({ esperas, today, children }: { esperas: Esperas; today: string; children: ReactNode }) {
  return <Ctx.Provider value={{ esperas, today }}>{children}</Ctx.Provider>;
}

/** A demanda desta chave (do cartão), se é uma demanda aberta da pessoa. */
export function useEspera(chave: string | undefined) {
  const { esperas, today } = useContext(Ctx);
  return { espera: chave ? esperas[chave] ?? null : null, today };
}

/** Selo no cartão fechado: "⏳ Aguardando Priscila · há 2 dias". */
export function EsperaSelo({ chave }: { chave?: string }) {
  const { espera, today } = useEspera(chave);
  if (!espera?.de) return null;
  return <span className="espera-selo" title="Esperando retorno: não conta como atraso">⏳ {textoEspera(espera, today)}</span>;
}

/** Dentro da demanda aberta: marcar que está esperando retorno de alguém, ou que o retorno chegou. */
export function EsperaBarra({ chave }: { chave?: string }) {
  const { espera, today } = useEspera(chave);
  const [abrir, setAbrir] = useState(false);
  const [nome, setNome] = useState('');
  const { busy, run } = useRun();
  if (!chave || !espera) return null;
  if (espera.de) return <EsperaPergunta chave={chave} e={espera} today={today} />;
  if (!abrir) {
    return (
      <div className="espera-barra">
        <button type="button" className="btn sm line" onClick={() => setAbrir(true)}><Icon name="clock" />Aguardando retorno</button>
        <span className="small muted">Parou porque está esperando alguém responder? Marque aqui e não conta como atraso.</span>
      </div>
    );
  }
  return (
    <form className="espera-barra" onSubmit={(ev) => { ev.preventDefault(); run(() => marcarEspera(chave, nome), `Marcado: aguardando ${nome.trim()}`); }}>
      <label className="small" htmlFor={`esp-${chave}`}><b>Aguardando retorno de</b></label>
      <input id={`esp-${chave}`} className="input" style={{ maxWidth: 240 }} autoFocus value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Priscila (cliente)" maxLength={80} />
      <button className="btn sm" disabled={busy || !nome.trim()}><Icon name="check" />Marcar</button>
      <button type="button" className="btn sm ghost" onClick={() => setAbrir(false)}>Cancelar</button>
      <span className="espera-alerta">
        🔴 Use só se a espera for real. Se o aguardo não for legítimo (ninguém te devia resposta, ou já tinham respondido e a demanda não foi feita por outro motivo) e isso for descoberto, você perde <b>100 pontos</b> no ranking.
      </span>
    </form>
  );
}

/** "Já teve retorno de fulana?" (na demanda e, uma vez por dia, no topo do Aprova). */
export function EsperaPergunta({ chave, e, today, topo = false }: { chave: string; e: Espera; today: string; topo?: boolean }) {
  const { busy, run } = useRun();
  const n = diasEsperando(e.desde, today);
  return (
    <div className={topo ? '' : 'espera-barra espera-on'}>
      <span className="small">
        {topo ? <><b>{e.cliente}</b> · {e.titulo}<br /></> : null}
        ⏳ <b>{textoEspera(e, today)}</b>{e.desde ? ` (marcado ${dayLabel(e.desde)})` : ''}. Já teve retorno de {e.de}?
        {n >= 1 ? ` Se ainda não, peça o retorno de novo para ${e.de}.` : ''}
      </span>
      <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: topo ? 6 : 0 }}>
        <button type="button" className="btn sm" disabled={busy} onClick={() => run(() => retornoChegou(chave), (r) => r.novoPrazo ? `Retorno chegou. Novo prazo: ${dayLabel(r.novoPrazo)}.` : 'Retorno chegou. Pode seguir com a demanda.')}>
          <Icon name="check" />Retorno chegou
        </button>
        {(topo || e.cobrado !== today) && (
          <button type="button" className="btn sm line" disabled={busy} onClick={() => run(() => aindaSemRetorno(chave), `Ok, amanhã o Aprova pergunta de novo.`)}>
            Ainda não, pedi de novo
          </button>
        )}
      </span>
    </div>
  );
}

type Res = { ok: true; novoPrazo?: string } | { ok: false; error: string };
function useRun() {
  const router = useRouter();
  const { toast } = useUI();
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<Res>, msg: string | ((r: { novoPrazo?: string }) => string)) {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(typeof msg === 'string' ? msg : msg(r));
    router.refresh();
  }
  return { busy, run };
}

/** Topo do Aprova, uma vez por dia: demandas esperando retorno que ainda não foram cobradas hoje. */
export function EsperaBanner({ name, viewing }: { name: string; viewing: boolean }) {
  const { esperas, today } = useContext(Ctx);
  const lista = Object.entries(esperas).filter(([, e]) => e.de && e.cobrado !== today);
  if (!lista.length || viewing) return null;
  return (
    <div className="task-banner hello-banner espera-banner" role="alert">
      <span>
        <b>{name}, {lista.length === 1 ? 'uma demanda está' : `${lista.length} demandas estão`} esperando retorno.</b> Já teve resposta?
        <ul className="rev-lista" style={{ display: 'grid', gap: 10 }}>
          {lista.map(([k, e]) => <li key={k}><EsperaPergunta chave={k} e={e} today={today} topo /></li>)}
        </ul>
      </span>
    </div>
  );
}
