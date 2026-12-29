'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/icon';
import { ClientePill } from '@/components/admin/filtros-demanda';
import { cardCor, ehEuropa, type CoresClientes } from '@/lib/cliente-cor';
import { avisoCriar } from '@/lib/avisos-cliente';
import { DriveBtn } from '@/components/admin/cliente-drive';
import { useNaoLidas } from '@/components/admin/conversa';
import { copyText, useUI } from '@/components/ui';
import { EsperaBarra, EsperaSelo } from '@/components/admin/espera';

/**
 * Demanda resumida (cor do cliente, tipo, título curto, prazo e "Abrir demanda").
 * Ao abrir, mostra a demanda inteira (briefing, links, botões) e dá para recolher de novo.
 */
export function DemandaCompacta({ cliente, tipo, titulo, status, cores, aberta = false, alvo, proximo, recesso = false, atraso = 0, multa = false, children }: {
  cliente: string; tipo: string; titulo: string; status?: ReactNode; cores?: CoresClientes;
  /** passagem de bastão (calendário): quem vem depois desta demanda ('cliente' = é a última etapa). Mostra o aviso verde. */
  proximo?: string | null;
  /** dias de atraso desta demanda (com `proximo`: troca o aviso verde pelo vermelho "fulana está esperando por você") */
  atraso?: number;
  /** 4+ dias úteis de atraso: faixa vermelha "ESTAMOS SUJEITOS A MULTA" (some quando entrega) */
  multa?: boolean;
  /** precisa sair antes do recesso: o aviso fala de fechar o cliente e entrar em recesso */
  recesso?: boolean;
  /** já abre aberta (ex.: devolvida para ajuste) */
  aberta?: boolean;
  /** chave(s) da demanda ("roteiro:id"): abre sozinha e rola até ela quando o link tem ?abrir=essa-chave (vindo do quadro) */
  alvo?: string | string[];
  children: ReactNode;
}) {
  const [open, setOpen] = useState(aberta);
  const ref = useRef<HTMLDivElement>(null);
  const chaves = (Array.isArray(alvo) ? alvo : alvo ? [alvo] : []).join('|');
  // mensagens novas no bate-papo desta demanda: balãozinho vermelho no card fechado
  const [novas] = useNaoLidas(chaves.split('|')[0] ?? '');
  useEffect(() => {
    if (!chaves) return;
    const pedida = new URLSearchParams(window.location.search).get('abrir');
    if (!pedida || !pedida.split(',').some((k) => chaves.split('|').includes(k))) return;
    setOpen(true);
    const t = setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    return () => clearTimeout(t);
  }, [chaves]);
  // Europa: dourado, selo de prioridade e sobe para o topo da lista (fuso horário)
  const eu = ehEuropa(cliente, cores);
  const aviso = avisoCriar(cliente);
  // "Aguardando retorno": só em cartão de uma demanda (o de várias alterações juntas abre cada uma por dentro)
  const unica = chaves && !chaves.includes('|') ? chaves : undefined;
  const selo = eu ? <span className="eu-selo" title="Cliente da Europa: entregar primeiro por causa do fuso">⭐ Europa · prioridade</span> : null;
  if (open) {
    return (
      <div ref={ref} className={`dem-wrap${eu ? ' europa' : ''}`} style={cardCor(cliente, cores)}>
        <div className="dem-wrap-top">
          <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}><ClientePill nome={cliente} cores={cores} />{selo}</span>
          <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <DriveBtn cliente={cliente} />
            <button type="button" className="btn sm ghost" onClick={() => setOpen(false)}><Icon name="x" />Recolher</button>
          </span>
        </div>
        {multa && <div className="multa-aviso"><b>🔴 ESTAMOS SUJEITOS A MULTA</b><span>Esta demanda está atrasada há 4 dias úteis ou mais. O cliente paga por este serviço: entregue hoje.</span></div>}
        {eu && <AvisoEuropa />}
        {aviso && <div className="roxo-aviso"><b>{aviso.titulo}</b><span>{aviso.texto}</span></div>}
        {proximo && (atraso > 0 ? <AvisoAtraso proximo={proximo} dias={atraso} /> : <AvisoBastao proximo={proximo} recesso={recesso} />)}
        <EsperaBarra chave={unica} />
        {children}
      </div>
    );
  }
  return (
    <section className={`card dem-mini cli-cor${eu ? ' europa' : ''}`} style={cardCor(cliente, cores)}>
      <div className="dem-mini-info">
        <div className="dem-mini-top"><ClientePill nome={cliente} cores={cores} />{selo}{aviso && <span className="roxo-selo" title={aviso.texto}>💜 Veja o Instagram dela</span>}<span className="subi-tag">{tipo}</span></div>
        <div className="dem-mini-t">{multa && <span className="multa-selo">🔴 ESTAMOS SUJEITOS A MULTA</span>}{titulo}</div>
        {proximo && (atraso > 0
          ? <span className="atraso-selo">⏰ Atrasada: {proximo === 'cliente' ? 'o cliente está esperando por você' : `${proximo} está esperando por você`}</span>
          : <span className="ultima-selo">{seloBastao(proximo, recesso)}</span>)}
      </div>
      <div className="dem-mini-act">
        <EsperaSelo chave={unica} />
        {novas > 0 && <button type="button" className="conv-pill" onClick={() => setOpen(true)} title="Mensagens novas no bate-papo"><Icon name="chat" />{novas}</button>}
        {status}
        <button type="button" className="btn sm" onClick={() => setOpen(true)}><Icon name="eye" />Abrir demanda</button>
      </div>
    </section>
  );
}

/** Demanda automática atrasada: quem vem depois está esperando (para a pessoa entender o efeito do atraso e a outra poder cobrar). */
function AvisoAtraso({ proximo, dias }: { proximo: string; dias: number }) {
  const quem = proximo === 'cliente' ? 'o cliente' : proximo;
  const quando = dias === 1 ? 'há 1 dia' : `há ${dias} dias`;
  return (
    <div className="atraso-aviso">
      <b>⏰ Atrasada {quando}: {proximo === 'cliente' ? 'o cliente está esperando por você' : `${proximo} está esperando por você`}</b>
      <span>
        Esta demanda é automática: assim que você entregar, ela vai direto para {quem}{proximo === 'cliente' ? ' aprovar' : ''}.
        {' '}<b>Quanto mais você atrasa, menos tempo você dá para {quem}</b>{proximo === 'cliente' ? ' aprovar e pedir alteração' : ' fazer a parte dela'}
        {proximo === 'cliente' ? '.' : ', e o conteúdo também atrasa para o cliente.'} Entregue o quanto antes.
      </span>
    </div>
  );
}

/** Selo curto do cartão fechado. */
function seloBastao(proximo: string, recesso: boolean) {
  if (recesso) return proximo === 'cliente'
    ? '🌴 Falta só você para fechar este cliente e entrar em recesso! Depois desta arte, vai para o cliente.'
    : `🌴 Falta você para fechar este cliente antes do recesso! Depois vai para ${proximo} e para o cliente.`;
  return proximo === 'cliente' ? '🌿 Demanda automática: depois desta arte, vai para o cliente. Atrasar diminui o tempo dele aprovar.' : `🌿 Demanda automática: depois de você, vai para ${proximo}. Atrasar diminui o prazo dela.`;
}

/** Calendário passando de mão em mão: quem vem depois e por que vale adiantar (antes do recesso: bora fechar). */
function AvisoBastao({ proximo, recesso }: { proximo: string; recesso: boolean }) {
  const fim = proximo === 'cliente';
  const passo = fim ? 'O texto já está pronto: só falta a sua arte para o conteúdo ir para o cliente aprovar.' : `Assim que você entregar, a arte vai sozinha para ${proximo} e, depois, o conteúdo vai para o cliente aprovar.`;
  // demanda automática: o atraso de quem vem antes come o prazo de quem vem depois
  const auto = fim
    ? <> <b>Esta demanda é automática: se você atrasar, diminui o tempo do cliente aprovar e pedir alteração.</b></>
    : <> <b>Esta demanda é automática: se você atrasar, diminui o prazo de {proximo} criar.</b></>;
  if (recesso) {
    return (
      <div className="ultima-aviso">
        <b>🌴 Bora fechar este cliente e entrar em recesso!</b>
        <span>{passo}{auto} Para todo mundo parar no recesso, os conteúdos deste cliente precisam estar entregues. Quanto antes você entregar, mais tempo o cliente tem para pedir alteração ainda antes do recesso, e ninguém fica com pendência.</span>
      </div>
    );
  }
  return (
    <div className="ultima-aviso">
      <b>{fim ? '🌿 Falta só você para concluir este cliente' : `🌿 Depois de você, vai para ${proximo}`}</b>
      <span>{passo}{auto} Se puder, adiante. Quanto antes o cliente recebe, mais tempo sobra para alguma alteração e menos coisa volta para a equipe.</span>
    </div>
  );
}

const PROMPT_EUROPA = 'Escreva este texto como um nativo escreveria, com expressões e jeito de falar naturais de quem mora lá (não é tradução ao pé da letra). '
  + 'Se for em inglês, use inglês britânico (UK). Se for em espanhol, use o espanhol da Espanha (castelhano peninsular), não o da América Latina.';

/** Cliente da Europa: texto como nativo (inglês britânico, espanhol da Espanha). Fica fixo dentro de toda demanda dele. */
function AvisoEuropa() {
  const { toast } = useUI();
  return (
    <div className="eu-aviso">
      <b>⭐ Cliente da Europa: texto escrito como nativo</b>
      <span>
        Ao pedir para o ChatGPT, não peça só “escreva em espanhol/inglês”. Peça para escrever <b>como um nativo fala</b>.
        Inglês: <b>britânico (UK)</b>. Espanhol: <b>da Espanha</b> (castelhano peninsular), não o da América Latina.
      </span>
      <div>
        <button type="button" className="btn sm line" onClick={async () => toast((await copyText(PROMPT_EUROPA)) ? 'Instrução copiada. Cole no ChatGPT junto com o texto.' : 'Não deu para copiar.')}>
          <Icon name="copy" />Copiar instrução para o ChatGPT
        </button>
      </div>
    </div>
  );
}
