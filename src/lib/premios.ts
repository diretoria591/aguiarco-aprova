/* Prêmios do ranking (revelação ao abrir o Aprova e cartão na aba Ranking). Fica fora do componente
 * 'use client' para a página do Ranking (servidor) conseguir ler a lista. */
export type Premio = { mes: string; equipeDesde: string; donaDesde: string; itens: string[]; obs: string };
export const PREMIOS: Premio[] = [
  {
    mes: '2026-12', equipeDesde: '2026-12-23', donaDesde: '2026-12-23',
    itens: ['Massagem relaxante: voucher de 60 minutos', '2 dias em Copacabana: Airbnb pago pela Aguiar&Co, para ir em casal (datas a combinar)'],
    obs: 'Transporte e alimentação ficam por conta da ganhadora. Não dá para ir? Troca a viagem por um Pix, e a massagem continua.',
  },
];
