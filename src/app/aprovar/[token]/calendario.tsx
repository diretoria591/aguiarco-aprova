'use client';

import { useMemo, useState } from 'react';
import type { Post } from '@/lib/types';

/**
 * Calendário do mês no fim da área de aprovação (pedido da Kim: clientes visuais, como a Suzane).
 * Cada dia com post mostra o tipo (carrossel, feed, reels, story) e a bolinha da situação; tocando no dia, a lista embaixo.
 */
type Tipo = 'carrossel' | 'feed' | 'reels' | 'story';
const tipoOf = (p: Post): Tipo =>
  p.format === 'carrossel' ? 'carrossel' : p.format === 'reels' || p.format === 'video' ? 'reels' : p.format === 'stories' || p.format === 'destaque' ? 'story' : 'feed';
const LABEL: Record<Tipo, string> = { carrossel: 'Carrossel', feed: 'Feed', reels: 'Reels', story: 'Story' };
const PLURAL: Record<Tipo, [string, string]> = { carrossel: ['carrossel', 'carrosséis'], reels: ['reels', 'reels'], feed: ['feed', 'feed'], story: ['story', 'stories'] };
const sit = (p: Post) => (p.status === 'approved' ? 'ok' : p.status === 'adjustment_requested' ? 'fix' : p.status === 'rejected' ? 'off' : 'wait');
const SIT_TXT = { ok: 'Aprovado', wait: 'Esperando sua aprovação', fix: 'Ajuste pedido', off: 'Reprovado' } as const;
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const hojeYMD = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function CalendarioPosts({ posts, mesInicial, podeVer, onVer }: {
  posts: Post[]; mesInicial: string; podeVer: (p: Post) => boolean; onVer: (p: Post) => void;
}) {
  const comData = useMemo(() => posts.filter((p) => p.status !== 'interno' && p.scheduled_date), [posts]);
  const meses = useMemo(() => Array.from(new Set([...comData.map((p) => p.scheduled_date!.slice(0, 7)), mesInicial])).sort(), [comData, mesInicial]);
  const [mes, setMes] = useState(mesInicial);
  const [dia, setDia] = useState<string | null>(null);
  if (!comData.length) return null;

  const [y, m] = mes.split('-').map(Number);
  const doMes = comData.filter((p) => p.scheduled_date!.startsWith(mes));
  const porDia = new Map<string, Post[]>();
  for (const p of doMes) porDia.set(p.scheduled_date!.slice(0, 10), [...(porDia.get(p.scheduled_date!.slice(0, 10)) ?? []), p]);
  const nDias = new Date(y, m, 0).getDate();
  const vazios = (new Date(y, m - 1, 1).getDay() + 6) % 7; // semana começa na segunda
  const hoje = hojeYMD();
  const dias = [...porDia.keys()].sort();
  const sel = dia && dia.startsWith(mes) ? dia : dias.find((d) => d >= hoje) ?? dias[0] ?? null;
  const i = meses.indexOf(mes);
  const ir = (k: string | undefined) => { if (k) { setMes(k); setDia(null); } };
  const conta = (['carrossel', 'reels', 'feed', 'story'] as Tipo[]).map((t) => [t, doMes.filter((p) => tipoOf(p) === t).length] as const).filter(([, n]) => n);
  const selDate = sel ? new Date(`${sel}T12:00:00`) : null;

  return (
    <section className="card pcal" aria-label="Calendário de conteúdo">
      <p className="eyebrow">Calendário de conteúdo</p>
      <div className="pcal-hd">
        <h2>{MESES[m - 1]} <b>{y}</b></h2>
        <div className="pcal-nav">
          <button type="button" aria-label="Mês anterior" disabled={i <= 0} onClick={() => ir(meses[i - 1])}>‹</button>
          <button type="button" aria-label="Próximo mês" disabled={i >= meses.length - 1} onClick={() => ir(meses[i + 1])}>›</button>
        </div>
      </div>
      {conta.length > 0 && (
        <div className="pcal-resumo">{conta.map(([t, n]) => <span key={t}><b>{n}</b> {PLURAL[t][n > 1 ? 1 : 0]}</span>)}</div>
      )}
      <div className="pcal-sem">{['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((d, k) => <div key={k}>{d}</div>)}</div>
      <div className="pcal-g">
        {Array.from({ length: vazios }, (_, k) => <div key={`v${k}`} className="d vazio" />)}
        {Array.from({ length: nDias }, (_, k) => {
          const ymd = `${mes}-${String(k + 1).padStart(2, '0')}`;
          const ps = porDia.get(ymd) ?? [];
          const fds = [0, 6].includes(new Date(y, m - 1, k + 1).getDay());
          return (
            <button key={ymd} type="button" disabled={!ps.length} onClick={() => setDia(ymd)}
              className={`d${ps.length ? ' tem' : ''}${fds ? ' fds' : ''}${sel === ymd ? ' sel' : ''}${ymd === hoje ? ' hoje' : ''}`}>
              <b>{k + 1}</b>
              {ps.slice(0, 3).map((p) => <span key={p.id} className={`ch ${tipoOf(p)} ${sit(p)}`}>{tipoOf(p) === 'story' && <i className="ring" />}{LABEL[tipoOf(p)]}</span>)}
              {ps.length > 3 && <span className="mais">+{ps.length - 3}</span>}
            </button>
          );
        })}
      </div>
      <div className="pcal-leg">
        <div><span className="sq carrossel" />Carrossel</div><div><span className="sq reels" />Reels</div>
        <div><span className="sq feed" />Feed</div><div><span className="sq story" />Story</div>
        <div><span className="dot ok" />Aprovado</div><div><span className="dot wait" />Esperando você</div>
        <div><span className="dot fix" />Ajuste pedido</div>
      </div>
      {sel && selDate && (
        <div className="pcal-dia">
          <h3>{SEMANA[selDate.getDay()].replace(/^./, (c) => c.toUpperCase())}, {selDate.getDate()} de {MESES[selDate.getMonth()].toLowerCase()}</h3>
          {(porDia.get(sel) ?? []).map((p) => {
            const capa = p.post_media?.find((x) => /^image|jpe?g|png|webp/i.test(x.file_type))?.file_url;
            return (
              <div key={p.id} className="it">
                <span className={`th ${tipoOf(p)}`} style={capa ? { backgroundImage: `url(${capa})` } : undefined} />
                <div><div className="t">{p.title}</div><div className="m">{LABEL[tipoOf(p)]} · <span className={`st ${sit(p)}`}>{SIT_TXT[sit(p)]}</span></div></div>
                {podeVer(p) && <button type="button" className="go" onClick={() => onVer(p)}>Ver</button>}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
