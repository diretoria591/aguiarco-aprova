'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Icon } from '@/components/icon';
import { Modal } from '@/components/ui';

/** Versão do tutorial de novidades: quem já viu esta não vê de novo. */
export const TOUR_VERSAO = '2026-12-conversa';
/** Versão anterior: quem já viu ela vê só o que entrou depois (a conversa pelo cartão do cliente). */
export const TOUR_ANTERIOR = '2026-12';

export type TourInfo = {
  /** o que mostrar para a pessoa */
  passos: ('demandas' | 'foto' | 'ranking' | 'rotinas' | 'textos' | 'semana' | 'delegar' | 'dona' | 'conversa')[];
  /** rotinas da pessoa ("repost", "overview"…) */
  rotinas: string[];
};

const ROTINA_TXT: Record<string, string> = {
  repost: 'Repost nos stories, todo dia: a demanda fica o dia todo e chega um lembrete 30 min antes do fim do seu expediente, se ainda não estiver feita.',
  overview: 'Revisão dos perfis, toda segunda: conferir se está tudo certo nos perfis dos clientes.',
  destaques: 'Destaques, a cada 15 dias: atualizar os destaques. Ao clicar em Feito, abre a mensagem pronta para avisar o cliente no WhatsApp.',
  material: 'Material da semana, toda segunda: perguntar a cada cliente como foi o fim de semana e se tem vídeo ou foto nova. A mensagem pronta já vem na demanda, com o botão do WhatsApp.',
  drive: 'Vídeos do Felipe no Drive (segunda, quarta e sexta): ver os vídeos novos e separar os que são prioridade.',
  sazonais: 'Conteúdos sazonais do Espaço HI (segunda, quarta e sexta, até as 15h): mapear o que não foi publicado e escrever as legendas. Ao clicar em Feito, vai sozinha para a Renata direcionar a edição. Sem vídeos novos? Um clique conclui.',
};

/** Mini tutorial do que é novo no Aprova, uma vez para cada pessoa, só com o que é da área dela. */
export function NovidadesTour({ name, profileId, info, save, onClose }: { name: string; profileId: string; info: TourInfo; save: boolean; onClose: () => void }) {
  const [i, setI] = useState(0);
  // só abre depois de confirmar no banco que a pessoa ainda não viu: uma aba antiga
  // (ou o app no celular voltando de segundo plano) pode ainda ter o tutorial guardado
  const [pronto, setPronto] = useState(false);
  const chave = `aprova_tour_${TOUR_VERSAO}_${profileId}`;
  useEffect(() => {
    let vivo = true;
    async function conferir() {
      let visto = false;
      try { visto = localStorage.getItem(chave) === '1'; } catch { /* sem armazenamento */ }
      if (!visto) {
        const { data } = await createClient().from('profiles').select('tour_visto').eq('id', profileId).maybeSingle();
        visto = (data as { tour_visto: string | null } | null)?.tour_visto === TOUR_VERSAO;
      }
      if (!vivo) return;
      if (visto) onClose(); else setPronto(true);
    }
    void conferir();
    const voltou = () => { if (document.visibilityState === 'visible') void conferir(); };
    window.addEventListener('pageshow', voltou);
    document.addEventListener('visibilitychange', voltou);
    return () => { vivo = false; window.removeEventListener('pageshow', voltou); document.removeEventListener('visibilitychange', voltou); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, profileId]);
  async function done() {
    try { localStorage.setItem(chave, '1'); } catch { /* noop */ }
    if (save) await createClient().from('profiles').update({ tour_visto: TOUR_VERSAO }).eq('id', profileId);
    onClose();
  }

  const todos: Record<TourInfo['passos'][number], { title: string; body: ReactNode }> = {
    conversa: {
      title: 'Iniciar conversa pelo cliente 💬',
      body: (
        <>
          <p>Agora todo <b>cartão de cliente</b> (em Clientes) tem o botão <span className="btn sm line" style={{ pointerEvents: 'none' }}><Icon name="chat" />Iniciar conversa</span>. Ao clicar, você escolhe:</p>
          <ul>
            <li><b>Falar sobre uma demanda</b>: aparecem as demandas abertas daquele cliente. Escolha uma e depois <b>Pedir atualização</b>, <b>Solicitar ajuste</b> ou <b>Deixar mensagem</b>. A mensagem fica no bate-papo da própria demanda.</li>
            <li><b>Deixar uma mensagem geral</b>: um recado sobre o cliente, sem precisar de demanda.</li>
          </ul>
          <p>Nada é enviado até você clicar em <b>Enviar</b>. Errou o caminho? Tem <b>Voltar</b> em todos os passos.</p>
          <div className="msg-banner" style={{ margin: 0 }}>
            <div className="msg-banner-head"><Icon name="chat" /><b>Mensagem para você? Aparece assim, no topo:</b></div>
            <p className="small" style={{ margin: 0 }}>O aviso vermelho fica em todas as páginas até você abrir a conversa. <b>Responda pelo botão “Responder”</b>, sempre pelo Aprova.</p>
          </div>
        </>
      ),
    },
    demandas: {
      title: 'Demandas: mais simples',
      body: (
        <>
          <p>Tudo o que é seu está em <b>Demandas → Meu quadro</b>. <b>Clique no cartão</b> e a demanda abre na hora.</p>
          <p>No menu, um <span className="ndot" style={{ marginLeft: 0 }}>!</span> vermelho mostra que tem coisa para você. Não aparece mais a quantidade.</p>
          <p>Links (Drive, documentos, Canva) agora têm cara de botão: <a className="rt-link" href="#" onClick={(e) => e.preventDefault()}>Abrir no Drive</a>. É só clicar.</p>
        </>
      ),
    },
    foto: {
      title: 'Coloque a sua foto',
      body: (
        <>
          <p>Os cartões das demandas agora mostram a <b>foto de quem vai fazer</b>, no lugar da letra.</p>
          <p>Logo depois deste tutorial abre a janela para você escolher a sua. Para trocar depois, é só clicar na sua bolinha no topo, ao lado do nome.</p>
        </>
      ),
    },
    ranking: {
      title: 'Ranking do mês 🏆',
      body: (
        <>
          <p>Todo mês tem <b>Ranking</b> (no menu). Quem fizer mais pontos ganha um <b>presente da Kim no dia 5</b>.</p>
          <ul>
            <li>Entregou <b>antes do prazo</b>: <b>+15</b>. No <b>dia do prazo</b>: <b>+10</b>. <b>Atrasada</b>: <b>−5</b>.</li>
            <li>Não voltou para ajuste (<b>sem retrabalho</b>): <b>+5 a mais</b>.</li>
            <li>Só pontua quando a Kim ou o João marcam como <b>concluída</b>. O que não foi entregue não conta.</li>
          </ul>
          <p>No topo aparece a sua posição e o que falta para passar quem está na frente. Clique em <b>Já vi, tô ciente</b> e ele volta em 3 dias.</p>
          <div className="rk-zap" style={{ margin: 0 }}>📵 <b>Só conta o que está no sistema.</b> Pediram por WhatsApp? Responda: <b>“sobe no Aprova pra mim, por favor”</b>.</div>
          <p className="small muted">Fez demandas pelo Bitrix em dezembro? Vai aparecer um aviso vermelho para você lançar, uma vez só.</p>
        </>
      ),
    },
    rotinas: {
      title: 'Suas rotinas chegam sozinhas',
      body: (
        <>
          <p>Algumas tarefas que se repetem agora viram demanda sozinhas no seu quadro:</p>
          <ul>{info.rotinas.map((r) => ROTINA_TXT[r] ? <li key={r}>{ROTINA_TXT[r]}</li> : null)}</ul>
          <p>O passo a passo está dentro de cada uma. Quando terminar, clique em <b>Feito</b>.</p>
        </>
      ),
    },
    textos: {
      title: 'Calendários, roteiros e copies',
      body: (
        <>
          <ul>
            <li>A entrega é <b>só o link do documento</b> (Google Docs). Não precisa escrever no Aprova.</li>
            <li>Roteiros e calendários mostram <b>“Atenção: leia o grupo com o cliente”</b>. Leia antes de começar.</li>
            <li>A ordem agora é <b>roteiro primeiro</b> (um mês antes), depois o calendário.</li>
            <li>Toda <b>sexta</b> o Aprova confere se cada cliente tem os posts do contrato. Se faltar, chega a demanda <b>“Completar posts (faltam N)”</b>, e a arte vai sozinha para a designer quando você entregar.</li>
          </ul>
        </>
      ),
    },
    semana: {
      title: 'Aviso de semana cheia',
      body: (
        <>
          <p>Toda <b>quarta</b>, se a sua semana seguinte estiver muito cheia, chega um e-mail <b>“Semana cheia”</b> com quantas entregas tem em cada dia.</p>
          <p>A ideia é você <b>adiantar</b> o que der, para não acumular.</p>
        </>
      ),
    },
    delegar: {
      title: 'Ao subir demanda: aviso de semana cheia',
      body: (
        <>
          <p>Quando você escolhe a pessoa de uma demanda e a semana dela está muito cheia, aparece um aviso amarelo:</p>
          <div className="alt-warn" style={{ margin: 0 }}><b className="t"><Icon name="alert" /> Semana cheia</b><p style={{ margin: '6px 0 0' }}>A semana de <b>Brenda</b> está <b>extremamente cheia</b>. Se possível, delegue para a <b>Carol</b>.</p></div>
          <p>Brenda → <b>Carol</b> e Renata → <b>Eduarda</b>. Não trava nada: é só uma sugestão.</p>
        </>
      ),
    },
    dona: {
      title: 'Para você, Kim',
      body: (
        <ul>
          <li><b>Sininho</b> no topo: vídeo que a Letícia entregou, números preenchidos, relatório pronto e reunião marcada.</li>
          <li><b>Cobrar hoje → Cobrar a equipe</b>: relatório pronto sem reunião marcada vira “Cobre a Renata de marcar a reunião”.</li>
          <li><b>Ranking</b>: dia 5 chega o e-mail com a ganhadora; na página você anota o presente.</li>
          <li><b>Completar posts</b>: toda sexta, demanda automática para o que faltar da meta do mês.</li>
        </ul>
      ),
    },
  };
  const steps = [
    { title: `Oi, ${name}! Tem novidade no Aprova ✨`, body: <><p>Separamos rapidinho <b>só o que mudou na sua área</b>. {info.passos.length === 1 ? 'É 1 passo só' : `São ${info.passos.length} passos`}.</p><p className="small muted">Leva menos de um minuto.</p></> },
    ...info.passos.map((k) => todos[k]),
  ];
  const last = i === steps.length - 1;
  const s = steps[i];
  if (!pronto) return null;
  return (
    <Modal title={<>{s.title}</>} onClose={done}
      foot={
        <>
          <span className="tut-dots" aria-label={`Passo ${i + 1} de ${steps.length}`}>
            {steps.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}
          </span>
          {i > 0 && <button className="btn line" onClick={() => setI(i - 1)}><Icon name="left" />Voltar</button>}
          {last
            ? <button className="btn" onClick={done}><Icon name="check" />Entendi</button>
            : <button className="btn" onClick={() => setI(i + 1)}>Próximo<Icon name="right" /></button>}
        </>
      }>
      <div className="tut-body">{s.body}</div>
    </Modal>
  );
}
