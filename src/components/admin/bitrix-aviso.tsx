'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Modal, useUI } from '@/components/ui';

type Lancada = { id: string; titulo: string; cliente: string; inicio: string; prazo: string; entregue: string };
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/**
 * Uma vez só (dezembro): aviso vermelho para quem está no ranking lançar o que entregou pelo Bitrix,
 * para somar no ranking. Some de vez quando a pessoa clica em "Terminei".
 */
export function BitrixAviso({ profileId, name, mes, viewing }: { profileId: string; name: string; mes: string; viewing: boolean }) {
  const router = useRouter();
  const { toast } = useUI();
  const [open, setOpen] = useState(false);
  const [feito, setFeito] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lista, setLista] = useState<Lancada[]>([]);
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const vazio = { titulo: '', cliente: '', inicio: '', prazo: '', entregue: '' };
  const [f, setF] = useState(vazio);
  const set = (k: keyof typeof vazio) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const nomeMes = new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', timeZone: 'UTC' });
  if (feito) return null;

  async function abrir() {
    setOpen(true);
    const { data } = await createClient().from('ranking_manuais').select('id, titulo, cliente, inicio, prazo, entregue').eq('profile_id', profileId).gte('prazo', `${mes}-01`).order('created_at');
    setLista((data ?? []) as Lancada[]);
  }

  async function lancar() {
    if (!f.titulo.trim()) return toast('Escreva o que foi feito.', 'err');
    if (!f.inicio || !f.prazo || !f.entregue) return toast('Preencha quando começou, o prazo e quando entregou.', 'err');
    if (f.prazo.slice(0, 7) !== mes) return toast(`O prazo precisa ser de ${nomeMes}.`, 'err');
    if (f.entregue < f.inicio) return toast('A entrega não pode ser antes do início.', 'err');
    if (f.entregue > hoje) return toast('A entrega não pode ser no futuro.', 'err');
    setBusy(true);
    const { data, error } = await createClient().from('ranking_manuais').insert({
      profile_id: profileId, titulo: f.titulo.trim().slice(0, 200), cliente: f.cliente.trim().slice(0, 120), inicio: f.inicio, prazo: f.prazo, entregue: f.entregue,
    }).select('id, titulo, cliente, inicio, prazo, entregue').single();
    setBusy(false);
    if (error) return toast(`Não foi possível lançar: ${error.message}`, 'err');
    setLista((l) => [...l, data as Lancada]);
    setF({ ...vazio, inicio: f.inicio, cliente: f.cliente });
    toast('Lançada! Pode lançar a próxima.');
  }

  async function apagar(id: string) {
    const { error } = await createClient().from('ranking_manuais').delete().eq('id', id);
    if (error) return toast(`Não foi possível apagar: ${error.message}`, 'err');
    setLista((l) => l.filter((x) => x.id !== id));
  }

  async function terminei() {
    setBusy(true);
    const { error } = await createClient().from('profiles').update({ bitrix_ok_em: new Date().toISOString() }).eq('id', profileId);
    setBusy(false);
    if (error) return toast(`Não foi possível salvar: ${error.message}`, 'err');
    setOpen(false); setFeito(true);
    toast(lista.length ? 'Pronto! Já está somando no seu ranking.' : 'Tudo certo!');
    router.refresh();
  }

  return (
    <>
      <div className="task-banner hello-banner late bitrix-aviso">
        <span><b>{name}, lance aqui as demandas que você entregou no Bitrix em {nomeMes}</b>, para acumular no seu ranking. É só uma vez.</span>
        <div className="hello-actions">
          <button className="btn sm" onClick={abrir} disabled={viewing}>Lançar agora</button>
        </div>
      </div>
      {open && (
        <Modal wide title={<>Demandas do <b>Bitrix</b> em {nomeMes}</>} onClose={() => setOpen(false)}
          foot={<>
            <button className="btn line" onClick={() => setOpen(false)} disabled={busy}>Depois</button>
            <button className="btn" onClick={terminei} disabled={busy}>{lista.length ? `Terminei (${lista.length} lançada${lista.length > 1 ? 's' : ''})` : 'Não tenho nenhuma'}</button>
          </>}>
          <p className="muted small" style={{ marginTop: 0 }}>Uma por uma: o que fez, de qual cliente, quando começou, o prazo que estava no Bitrix e quando entregou. Entregue até o prazo conta como no prazo.</p>
          <div className="rk-zap">📵 Só vale o que foi pedido no <b>Bitrix</b> ou no Aprova. O que foi pedido ou entregue pelo <b>WhatsApp não conta</b>. Daqui pra frente, se alguém pedir por WhatsApp, responda: <b>“sobe no Aprova pra mim, por favor”</b>.</div>
          <div className="rk-form">
            <label>O que você fez<input className="input" value={f.titulo} onChange={set('titulo')} placeholder="Ex.: 3 artes de feed" maxLength={200} /></label>
            <label>Cliente<input className="input" value={f.cliente} onChange={set('cliente')} placeholder="Ex.: Bela Escala" maxLength={120} /></label>
            <label>Quando começou<input className="input" type="date" value={f.inicio} max={hoje} onChange={set('inicio')} /></label>
            <label>Prazo<input className="input" type="date" value={f.prazo} min={`${mes}-01`} onChange={set('prazo')} /></label>
            <label>Quando entregou<input className="input" type="date" value={f.entregue} max={hoje} onChange={set('entregue')} /></label>
            <div style={{ alignSelf: 'end' }}><button type="button" className="btn line" disabled={busy} onClick={lancar}>+ Lançar</button></div>
          </div>
          {lista.length > 0 && (
            <ul className="rk-itens" style={{ marginTop: 12 }}>
              {lista.map((m) => (
                <li key={m.id}>
                  <span>{m.titulo}{m.cliente ? ` · ${m.cliente}` : ''}</span>
                  <span className="small muted">começou {dm(m.inicio)} · prazo {dm(m.prazo)} · entregue {dm(m.entregue)}</span>
                  <span className="row" style={{ gap: 6 }}>
                    <span className={`status ${m.entregue <= m.prazo ? 'aprovado' : 'atraso'}`}>{m.entregue <= m.prazo ? 'No prazo' : 'Atrasada'}</span>
                    <button type="button" className="btn line sm" onClick={() => apagar(m.id)} aria-label="Apagar" title="Apagar">✕</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}
    </>
  );
}
