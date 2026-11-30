'use client';

import { useState } from 'react';
import { Icon } from '@/components/icon';
import { PedirPerfil, PerfilCard } from '@/components/admin/perfil-ui';
import type { Doer } from '@/lib/alteracoes';
import type { PerfilPedido } from '@/lib/perfil';

type Aba = 'conferir' | 'equipe' | 'concluidos';

export function PerfilView({ rows, doers, reviewer, meId, clients, today, error }: {
  rows: PerfilPedido[]; doers: Doer[]; reviewer: boolean; meId: string; clients: { id: string; name: string }[]; today: string; error: string | null;
}) {
  const conferir = rows.filter((p) => p.status === 'revisao');
  const equipe = rows.filter((p) => p.status === 'fazendo');
  const concluidos = rows.filter((p) => p.status === 'concluido');
  const [pedir, setPedir] = useState(!rows.length);
  const [aba, setAba] = useState<Aba>(conferir.length ? 'conferir' : 'equipe');
  const late = equipe.filter((p) => p.due_date && p.due_date < today).length;
  const list = aba === 'conferir' ? conferir : aba === 'equipe' ? equipe : concluidos;
  const ABAS: { key: Aba; label: string; n: number; hot: boolean; empty: string }[] = [
    { key: 'conferir', label: 'Para conferir', n: conferir.length, hot: conferir.length > 0, empty: 'Nada esperando conferência.' },
    { key: 'equipe', label: 'Com a equipe', n: equipe.length, hot: late > 0, empty: 'Ninguém está fazendo alteração no perfil agora.' },
    { key: 'concluidos', label: 'Concluídos', n: concluidos.length, hot: false, empty: 'Os concluídos aparecem aqui por 45 dias.' },
  ];
  return (
    <>
      <div className="hello">
        <div><p className="eyebrow">Foto, bio, link, fixados</p><h1>Alterações no <b>perfil</b></h1></div>
        {!pedir && <button className="btn" onClick={() => setPedir(true)}><Icon name="plus" />Pedir alteração no perfil</button>}
      </div>
      {error && <div className="card empty" style={{ marginBottom: 16 }}><p style={{ margin: 0 }}>Não foi possível carregar: {error}. Rode a migration <code>2026-11-30_perfil_e_conversas.sql</code> no Supabase.</p></div>}
      {pedir && (
        <div className="rp-section">
          <div className="rp-head" style={{ marginBottom: 8 }}><h2 style={{ margin: 0, fontSize: 16, color: 'var(--ink)' }}>Pedir alteração no perfil</h2>
            <button className="btn sm ghost" onClick={() => setPedir(false)}><Icon name="x" />Fechar</button></div>
          <PedirPerfil doers={doers} clients={clients} today={today} onDone={() => { setPedir(false); setAba('equipe'); }} />
        </div>
      )}
      <div className="tabs" role="tablist">
        {ABAS.map((t) => (
          <button key={t.key} type="button" className={`tab${aba === t.key ? ' on' : ''}`} role="tab" aria-selected={aba === t.key} onClick={() => setAba(t.key)}>
            {t.label}<span className={`n${t.hot ? ' hot' : ''}`}>{t.n}</span>
          </button>
        ))}
      </div>
      {!list.length && <div className="card empty"><p style={{ margin: 0 }}>{ABAS.find((t) => t.key === aba)!.empty}</p></div>}
      <div className="alt-list">{list.map((p) => <PerfilCard key={p.id} p={p} today={today} meId={meId} reviewer={reviewer} />)}</div>
    </>
  );
}
