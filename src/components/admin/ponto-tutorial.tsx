'use client';

import { useState, type ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Icon } from '@/components/icon';
import { Modal } from '@/components/ui';

/** Mini cartão de bater ponto, só para mostrar no tutorial. */
function Demo({ status, tone, botao, outro, horas }: {
  status: string; tone: 'off' | 'on' | 'lunch' | 'done'; botao?: string; outro?: string; horas: (string | null)[];
}) {
  const cores = { off: ['var(--line-2)', 'var(--muted)'], on: ['var(--ok-bg)', 'var(--ok)'], lunch: ['var(--wait-bg)', 'var(--wait)'], done: ['var(--sand-2)', 'var(--brown)'] }[tone];
  const nomes = ['Início', 'Almoço', 'Volta', 'Fim'];
  return (
    <div className="tut-demo" style={{ justifyItems: 'stretch', width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <b style={{ fontSize: 22, fontVariantNumeric: 'tabular-nums' }}>{horas.filter(Boolean).slice(-1)[0] ?? '08:58'}</b>
        <span style={{ fontSize: 12, fontWeight: 500, padding: '2px 10px', borderRadius: 999, background: cores[0], color: cores[1] }}>{status}</span>
      </div>
      {botao && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <span className="btn sm" style={{ pointerEvents: 'none' }}>{botao}</span>
          {outro && <span className="btn sm line" style={{ pointerEvents: 'none' }}>{outro}</span>}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
        {nomes.map((n, k) => (
          <div key={n} style={{ background: horas[k] ? 'var(--surface)' : 'transparent', border: '1px solid var(--line)', borderRadius: 8, padding: '4px 8px' }}>
            <div className="small muted">{n}</div>
            <b style={{ fontSize: 13 }}>{horas[k] ?? '—'}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Tutorial do Ponto: abre sozinho no primeiro acesso de quem bate ponto
 * e pode ser revisto pelo botão "Como funciona" na aba Ponto.
 */
export function PontoTutorial({ name, profileId, save, onClose }: {
  name: string; profileId: string;
  /** grava que a pessoa já viu (não grava quando a Kim está no "Ver como" ou quando é só para rever) */
  save: boolean; onClose: () => void;
}) {
  const [i, setI] = useState(0);

  async function done() {
    if (save) await createClient().from('profiles').update({ tutorial_ponto_at: new Date().toISOString() }).eq('id', profileId);
    onClose();
  }

  const steps: { title: string; body: ReactNode }[] = [
    {
      title: `Oi, ${name}! Agora o ponto é pelo Aprova`,
      body: (
        <>
          <p>A partir de hoje você registra o seu dia aqui mesmo, na aba <b>Ponto</b> do menu.</p>
          <p>São <b>4 batidas por dia</b>: quando começa, quando sai para o almoço, quando volta e quando termina. Leva um clique cada.</p>
          <p>Vamos ver como funciona? São 5 passos rápidos.</p>
        </>
      ),
    },
    {
      title: '1. Começou a trabalhar? Inicie o expediente',
      body: (
        <>
          <p>Assim que começar, abra o menu, entre em <b>Ponto</b> e clique em <b>Iniciar expediente</b>.</p>
          <Demo status="Ainda não bateu o ponto" tone="off" botao="Iniciar expediente" horas={[null, null, null, null]} />
          <div className="tut-note"><Icon name="clock" /> <span>O horário registrado é <b>o do momento do clique</b>. Por isso, bata na hora certinha.</span></div>
        </>
      ),
    },
    {
      title: '2. Hora do almoço',
      body: (
        <>
          <p>Ao sair para almoçar, clique em <b>Sair para o almoço</b>. Na volta, clique em <b>Voltar do almoço</b>.</p>
          <Demo status="No almoço" tone="lunch" botao="Voltar do almoço" horas={['08:58', '12:30', null, null]} />
          <p className="small muted">O tempo de almoço não conta nas horas trabalhadas.</p>
        </>
      ),
    },
    {
      title: '3. Terminou? Finalize o expediente',
      body: (
        <>
          <p>No fim do dia, clique em <b>Finalizar expediente</b>. Pronto, o dia está fechado.</p>
          <Demo status="Expediente encerrado" tone="done" horas={['08:58', '12:30', '13:30', '18:02']} />
          <p>Na mesma tela você vê <b>quantas horas trabalhou hoje</b> e a tabela do mês com o seu total.</p>
        </>
      ),
    },
    {
      title: '4. Esqueceu ou bateu errado?',
      body: (
        <>
          <p>Sem problema. <b>Avise a Kim</b>: ela consegue ajustar o horário ou apagar a batida.</p>
          <p>Se esqueceu de bater, bata assim que lembrar e avise a Kim do horário certo.</p>
          <div className="tut-note"><Icon name="eye" /> <span>Só você e a Kim veem o seu ponto.</span></div>
          <p className="small muted">Para ver este tutorial outra vez, clique em <b>Como funciona</b> na aba Ponto.</p>
        </>
      ),
    },
  ];
  const last = i === steps.length - 1;
  const s = steps[i];

  return (
    <Modal
      title={<>{s.title}</>}
      onClose={done}
      foot={
        <>
          <span className="tut-dots" aria-label={`Passo ${i + 1} de ${steps.length}`}>
            {steps.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}
          </span>
          {i > 0 && <button className="btn line" onClick={() => setI(i - 1)}><Icon name="left" />Voltar</button>}
          {last
            ? <button className="btn" onClick={done}><Icon name="check" />Entendi, bater o ponto</button>
            : <button className="btn" onClick={() => setI(i + 1)}>Próximo<Icon name="right" /></button>}
        </>
      }
    >
      <div className="tut-body">{s.body}</div>
    </Modal>
  );
}
