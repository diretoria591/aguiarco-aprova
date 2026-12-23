/* Prêmios do ranking e as "revelações" (cartões que aparecem ao abrir o Aprova).
 * Fica fora dos componentes 'use client' para as páginas do servidor conseguirem ler. */
import { PONTOS } from './ranking';

export type Premio = { mes: string; itens: string[]; obs: string };
/** prêmio do mês (cartão na aba Ranking) */
export const PREMIOS: Premio[] = [
  {
    mes: '2026-12',
    itens: ['Massagem relaxante: voucher de 60 minutos', '2 dias em Copacabana: Airbnb pago pela Aguiar&Co, para ir em casal (datas a combinar)'],
    obs: 'Transporte e alimentação ficam por conta da ganhadora. Não dá para ir? Troca a viagem por um Pix, e a massagem continua.',
  },
];

/** Um cartão. `digitado` aparece sendo digitado; `**negrito**` vale nos textos. */
export type Cartao = {
  tema: 'escuro' | 'creme' | 'branco'; eyebrow: string;
  digitado?: string; titulo?: string; serif?: string; icone?: 'flor';
  textos: string[]; mini?: string;
};
/** quem vê: a dona, quem disputa o ranking e/ou o João */
export type Publico = 'dona' | 'ranking' | 'joao';
export type Revelacao = {
  id: string; nome: string; publico: Publico[];
  /** a partir de quando aparece (a dona pode ver antes, para conferir) */
  desde: string; donaDesde: string; ate: string;
  cartoes: Cartao[];
  /** aviso curto no WhatsApp (modelo "mensagem recebida"), para quem disputa o ranking */
  whatsapp?: { dia: string; hora: string; texto: string };
};

const site = () => (process.env.NEXT_PUBLIC_SITE_URL || 'https://aguiarco-aprova.vercel.app').replace(/\/$/, '');

export const REVELACOES: Revelacao[] = [
  {
    id: '2026-12', nome: 'Prêmio do ranking de dezembro', publico: ['dona', 'ranking', 'joao'],
    desde: '2026-12-23', donaDesde: '2026-12-23', ate: '2026-12-31',
    cartoes: [
      { tema: 'escuro', eyebrow: 'Faltam 10 dias', digitado: 'Chegou a hora', titulo: 'de revelar o prêmio.', textos: ['O mês está acabando e o ranking está pegando fogo. Quer saber o que a ganhadora de dezembro vai levar?'] },
      { tema: 'creme', eyebrow: 'Antes, um recado', digitado: 'Dezembro foi', titulo: 'um mês cansativo.', textos: ['Muita entrega, muito prazo, cliente pedindo tudo para ontem. E vocês deram conta.', 'Por isso, o prêmio deste mês é especial: é para descansar.'] },
      { tema: 'branco', eyebrow: 'O prêmio de dezembro', icone: 'flor', serif: 'Uma massagem relaxante', textos: ['Voucher de **60 minutos** para a ganhadora começar janeiro renovada, leve e descansada.'] },
      { tema: 'escuro', eyebrow: 'E tem mais', digitado: '2 dias em', titulo: 'Copacabana', textos: ['Um Airbnb em Copacabana pago pela Aguiar&Co, **para ir em casal**: leve mais uma pessoa. As datas a gente combina.'], mini: 'Transporte e alimentação ficam por conta da ganhadora. Não dá para ir? Sem problema: troca a viagem por um Pix, e a massagem continua.' },
    ],
  },
  {
    id: '2026-12-dicas', nome: 'Dicas para pontuar mais', publico: ['dona', 'ranking'],
    desde: '2026-12-24', donaDesde: '2026-12-23', ate: '2026-12-31',
    cartoes: [
      { tema: 'escuro', eyebrow: 'Jingle bell, jingle bell', digitado: 'Tenho outra', titulo: 'notícia para você.', textos: ['Ontem vocês conheceram o prêmio do ranking. Essa é a boa notícia.', 'Agora, a outra…'] },
      { tema: 'creme', eyebrow: 'A notícia', digitado: 'As demandas', titulo: 'não são eternas.', textos: ['Com o recesso chegando, elas já estão acabando.', 'E quando acabam, acaba também a chance de pontuar.'] },
      { tema: 'branco', eyebrow: 'A estratégia', serif: 'Não é só no prazo. É antes do prazo.', textos: [`**Antes do prazo vale +${PONTOS.antes}.** No dia, +${PONTOS.noDia}.`, 'Quem adianta as próximas demandas acumula mais pontos enquanto ainda tem demanda para entregar.'] },
      { tema: 'escuro', eyebrow: '3 dicas para pontuar mais', digitado: 'Boa sorte!', textos: [`**1.** Entregue as demandas de hoje no dia: +${PONTOS.noDia}.`, `**2.** Adiante as que vencem nos próximos dias: +${PONTOS.antes}.`, `**3.** Capriche para não voltar para ajuste: +${PONTOS.semRetrabalho} a mais.`] },
    ],
    whatsapp: { dia: '2026-12-24', hora: '09:00', texto: `🔔 Jingle bell, jingle bell… Tem novidade do ranking te esperando no Aprova. Abre lá: ${site()}/dashboard` },
  },
];
