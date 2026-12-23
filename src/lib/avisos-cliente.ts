import { normNome } from './cliente-cor';

/**
 * Lembretes fixos por cliente para quem CRIA (texto, roteiro, arte), combinados com a Kim.
 * Aparecem em roxo dentro de toda demanda do cliente (e um selo roxo no cartão fechado).
 */
const AVISOS_CRIAR: Record<string, { titulo: string; texto: string }> = {
  [normNome('Suzane Bressan')]: {
    titulo: '💜 Material da Suzane: não se baseie só no Drive',
    texto: 'A Suzane tem muito material e não sobe tudo no Drive. Antes de criar, entre no Instagram dela (não precisa de login e senha, é só abrir o perfil) e veja o que ela já postou. '
      + 'Achou um material muito bom que não está no Drive? Peça para a Suzane. Ela já sabe que a gente pode pedir.',
  },
};

export const avisoCriar = (cliente: string | null | undefined) => AVISOS_CRIAR[normNome(cliente)] ?? null;
