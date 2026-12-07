'use client';

import { useMemo, useState } from 'react';
import { currentMonth, firstName, monthLabel, todayYMD } from '@/lib/format';
import { EDICOES_TOKEN_RE, brl, edicoesSupabase, type EdicoesData, type EdicaoEntrega } from '@/lib/edicoes';
import { Icon } from '@/components/icon';
import { Wordmark, useUI } from '@/components/ui';
import { errMsg } from '@/components/admin/client-form';

const fmtDia = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
const SETE_DIAS = 7 * 24 * 3600 * 1000;

export function EdicoesView({ token, initial }: { token: string; initial: EdicoesData }) {
  const { toast, confirm } = useUI();
  const [data, setData] = useState(initial);
  const [cliente, setCliente] = useState('');
  const [outro, setOutro] = useState('');
  const OUTRO = '__outro__';
  const nomeCliente = cliente === OUTRO ? outro.trim() : cliente.trim();
  const [video, setVideo] = useState('');
  const [link, setLink] = useState('');
  const [dia, setDia] = useState(todayYMD());
  const [busy, setBusy] = useState(false);

  async function reload() {
    if (!EDICOES_TOKEN_RE.test(token)) return;
    const { data: d } = await edicoesSupabase().rpc('editora_get', { p_token: token });
    if (d) setData(d as EdicoesData);
  }

  async function enviar() {
    if (!nomeCliente) return toast(cliente === OUTRO ? 'Escreva o nome do cliente.' : 'Escolha o cliente.', 'err');
    if (!/^https?:\/\//i.test(link.trim())) return toast('Cole o link do vídeo (começa com https://).', 'err');
    setBusy(true);
    const { error } = await edicoesSupabase().rpc('editora_add', {
      p_token: token, p_cliente: nomeCliente, p_video: video.trim(), p_link: link.trim(), p_data: dia || null,
    });
    setBusy(false);
    if (error) return toast(errMsg(error), 'err');
    setVideo(''); setLink(''); setDia(todayYMD());
    toast('Edição registrada. Obrigada!');
    await reload();
  }

  async function apagar(e: EdicaoEntrega) {
    const ok = await confirm({
      title: <>Apagar <b>esta edição</b>?</>,
      text: `${e.cliente}${e.video ? ` · ${e.video}` : ''} (${fmtDia(e.entregue_em)})`,
      okLabel: 'Apagar', danger: true,
    });
    if (!ok) return;
    const { error } = await edicoesSupabase().rpc('editora_del', { p_token: token, p_id: e.id });
    if (error) return toast(errMsg(error), 'err');
    toast('Edição apagada.');
    await reload();
  }

  // separado por mês (mais recente primeiro)
  const meses = useMemo(() => {
    const m = new Map<string, EdicaoEntrega[]>();
    for (const e of data.entregas) {
      const k = e.entregue_em.slice(0, 7);
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [data.entregas]);

  const agora = currentMonth();
  const doMes = meses.find(([k]) => k === agora)?.[1] ?? [];
  const totalMes = doMes.reduce((s, e) => s + Number(e.valor), 0);

  return (
    <>
      <header className="ptop">
        <div className="in">
          <span className="brand"><Wordmark /></span>
          <div className="client">Minhas edições<b>{data.nome}</b></div>
        </div>
      </header>
      <main className="pmain">
        <div className="rt-hero">
          <div className="s">Oi, {firstName(data.nome)}! Em {monthLabel(agora).split(' ')[0].toLowerCase()} você já entregou</div>
          <div className="big">{doMes.length}</div>
          <div className="s">{doMes.length === 1 ? 'edição' : 'edições'} · <b>{brl(totalMes)}</b> a receber</div>
        </div>

        <h2 className="rt-h2">Registrar <b>entrega</b></h2>
        <div className="card rt-pad">
          <div className="field"><label htmlFor="ed-cli">Cliente</label>
            <select id="ed-cli" className="input" value={cliente} onChange={(e) => setCliente(e.target.value)}>
              <option value="">Escolha o cliente…</option>
              {data.clientes.map((c) => <option key={c} value={c}>{c}</option>)}
              <option value={OUTRO}>Outro cliente (escrever o nome)</option>
            </select>
            {cliente === OUTRO && (
              <input className="input" value={outro} maxLength={120} autoFocus aria-label="Nome do cliente"
                onChange={(e) => setOutro(e.target.value)} placeholder="Nome do cliente" />
            )}
          </div>
          <div className="field"><label htmlFor="ed-vid">Qual vídeo? <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
            <input id="ed-vid" className="input" value={video} maxLength={200} onChange={(e) => setVideo(e.target.value)} placeholder="Ex.: Reels 08/12 · skincare" />
          </div>
          <div className="field"><label htmlFor="ed-link">Link do vídeo editado</label>
            <input id="ed-link" className="input" type="url" inputMode="url" value={link} maxLength={1000} onChange={(e) => setLink(e.target.value)} placeholder="https://drive.google.com/…" />
          </div>
          <div className="field"><label htmlFor="ed-dia">Data da entrega</label>
            <input id="ed-dia" className="input" type="date" value={dia} max={todayYMD()} onChange={(e) => setDia(e.target.value)} />
            <span className="hint">Cada edição: {brl(data.valor)}.</span>
          </div>
          <button className="btn block" disabled={busy} onClick={enviar}>{busy ? 'Enviando…' : 'Registrar edição'}</button>
        </div>

        <h2 className="rt-h2">Minhas <b>entregas</b></h2>
        {meses.length === 0 && <div className="card empty"><h3>Nenhuma edição <b>ainda</b></h3><p>As edições que você registrar aparecem aqui, separadas por mês.</p></div>}
        <div className="rt-stack">
          {meses.map(([k, lista]) => {
            const total = lista.reduce((s, e) => s + Number(e.valor), 0);
            return (
              <details key={k} className="card ed-mes" open={k === agora || k === meses[0][0]}>
                <summary>
                  <span className="ed-mes-t">{monthLabel(k)}{k === agora && <span className="ed-atual">atual</span>}</span>
                  <span className="ed-mes-n">{lista.length} {lista.length === 1 ? 'edição' : 'edições'} · <b>{brl(total)}</b></span>
                </summary>
                <div className="ed-lista">
                  {lista.map((e) => (
                    <div key={e.id} className="ed-item">
                      <div className="ed-info">
                        <b>{e.cliente}</b>
                        <div className="muted small">{fmtDia(e.entregue_em)}{e.video ? ` · ${e.video}` : ''} · {brl(e.valor)}</div>
                      </div>
                      <div className="ed-acoes">
                        <a className="rt-link" href={e.link} target="_blank" rel="noreferrer">Ver vídeo</a>
                        {Date.now() - new Date(e.created_at).getTime() < SETE_DIAS && (
                          <button className="btn line sm" aria-label="Apagar" title="Apagar" onClick={() => apagar(e)}><Icon name="trash" /></button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            );
          })}
        </div>
        <div className="pfoot"><Wordmark className="wm" /></div>
      </main>
    </>
  );
}
