'use client';

import { useEffect, useState } from 'react';
import { Icon } from '@/components/icon';
import { dayLabel, nextWorkday } from '@/lib/alteracoes';
import { CARGA_VAZIA, diaCheio, naDia, semanaCheia, textoCheio, type Carga } from '@/lib/carga';
import { cargaEquipe } from '@/app/dashboard/carga-actions';

/** Carga do dia de cada pessoa da lista (carrega uma vez ao abrir a tela). */
export function useCarga(ids: string[]): Carga {
  const [c, setC] = useState<Carga>(CARGA_VAZIA);
  const key = [...ids].sort().join(',');
  useEffect(() => {
    let alive = true;
    if (key) cargaEquipe(key.split(',')).then((r) => { if (alive) setC(r); }).catch(() => {});
    return () => { alive = false; };
  }, [key]);
  return c;
}

/** Próximo dia de entrega da pessoa (depois de `after`) que ainda não está no limite. */
export function nextFreeDay(c: Carga, id: string, days: number[], after: string) {
  let d = nextWorkday(days, after);
  for (let i = 0; i < 30 && diaCheio(c, id, d); i++) d = nextWorkday(days, d);
  return d;
}

/**
 * Dia cheio: bloqueia e mostra o botão "Muito urgente", que libera mandar mesmo assim.
 * Não mostra nada quando a pessoa ainda tem espaço no dia.
 */
export function CargaAviso({ who, id, due, carga, urgente, setUrgente, livre, onLivre }: {
  who: string; id: string | null | undefined; due: string | null | undefined; carga: Carga;
  urgente: boolean; setUrgente: (v: boolean) => void;
  /** dia livre sugerido (botão "Usar …") */
  livre?: string; onLivre?: () => void;
}) {
  const sem = semanaCheia(carga, id, due);
  const nome = who.split(' ')[0];
  const delegar = sem && <>A semana de <b>{nome}</b> ({sem.periodo}) está <b>extremamente cheia</b>: {sem.total} entregas.{sem.backup ? <> Se possível, delegue para a <b>{sem.backup}</b>.</> : ' Se possível, escolha outra pessoa ou outra semana.'}</>;
  if (!id || !due || !diaCheio(carga, id, due)) {
    // ainda cabe: mostra quantas a pessoa já tem no dia, para quem está passando não perder a mão
    const n = id && due ? naDia(carga, id, due) : 0;
    const max = id ? carga.max[id] : null;
    const info = n > 0 && <span className="hint" style={{ display: 'block', marginTop: 6 }}>{nome} já tem <b>{n} demanda{n > 1 ? 's' : ''}</b> para {dayLabel(due!, true)}{max ? ` (limite ${max})` : ''}.</span>;
    if (!delegar) return info || null;
    return (
      <div className="alt-warn" role="alert" style={{ marginTop: 8 }}>
        <b className="t"><Icon name="alert" /> Semana cheia</b>
        <p style={{ margin: '6px 0 0' }}>{delegar}</p>
        {info}
      </div>
    );
  }
  return (
    <div className="alt-warn" role="alert" style={{ marginTop: 8 }}>
      <b className="t"><Icon name="alert" /> Dia cheio</b>
      <p style={{ margin: '6px 0 10px' }}>{textoCheio(who, carga, id, due)} {urgente ? 'Vai como muito urgente.' : 'Escolha outro dia.'}</p>
      {delegar && <p style={{ margin: '0 0 10px' }}>{delegar}</p>}
      <div className="row">
        {livre && onLivre && !urgente && <button type="button" className="btn sm" onClick={onLivre}>Usar {dayLabel(livre)}</button>}
        <button type="button" className={`btn sm ${urgente ? '' : 'line'}`} aria-pressed={urgente} onClick={() => setUrgente(!urgente)}>
          <Icon name="alert" />{urgente ? 'Muito urgente ✓' : 'Muito urgente: mandar mesmo assim'}
        </button>
      </div>
    </div>
  );
}
