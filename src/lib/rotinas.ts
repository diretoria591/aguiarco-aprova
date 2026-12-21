/* Rotinas: tarefas que o Aprova cria sozinho (repost diário, overview semanal, destaques a cada 15 dias, Drive e sazonais dia sim, dia não, TikTok a cada 10 dias úteis). Sem banco. */
import { addDays } from './alteracoes';

export type RotinaTipo = 'repost' | 'overview' | 'destaques' | 'drive' | 'sazonais' | 'material' | 'material_direcionar' | 'tiktok' | 'tiktok_drive' | 'comentarios' | 'comentarios_2' | 'marcacoes';
export type RotinaFreq = 'diaria' | 'semanal' | 'quinzenal' | 'dias_uteis';
export type Rotina = {
  id: string; tipo: RotinaTipo; profile_id: string; freq: RotinaFreq;
  /** semanal: 1 = segunda … 5 = sexta */
  dia_semana: number;
  /** diária só nestes dias da semana (vazio = seg a sex) */
  dias?: number[] | null;
  /** a partir de que hora cria, "HH:MM" */
  hora: string;
  /** repost: lembrete por e-mail nesta hora (30 min antes do fim do expediente), se ainda não estiver feito */
  aviso?: string | null;
  /** clientes; vazio = os clientes que a pessoa agenda */
  client_ids: string[];
  /** uma tarefa por cliente (destaques) ou uma só com a lista */
  por_cliente: boolean;
  ativo: boolean;
  /** recesso: não cria nada entre essas datas (inclusive) */
  pausa_ini?: string | null; pausa_fim?: string | null;
  /** outras pausas (feriados), cada uma de ini a fim */
  pausas?: { ini: string; fim: string }[] | null;
  /** dias_uteis: primeiro dia (YYYY-MM-DD) e de quantos em quantos dias úteis repete (dias de pausa não contam) */
  inicio?: string | null; intervalo?: number | null;
};

/** 1 = segunda … 7 = domingo */
export const diaSemana = (ymd: string) => ((new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
const util = (ymd: string) => diaSemana(ymd) <= 5;
const proxUtil = (ymd: string) => { let d = ymd; while (!util(d)) d = addDays(d, 1); return d; };
/** n dias úteis depois */
export const diasUteis = (ymd: string, n: number) => { let d = ymd; for (let i = 0; i < n; i++) d = proxUtil(addDays(d, 1)); return d; };

/** Hoje é dia desta rotina? Diária: seg a sex. Semanal: no dia da semana. Quinzenal: dia 1 e 16 (ou o próximo dia útil). */
export function ehDia(r: Pick<Rotina, 'freq' | 'dia_semana' | 'pausa_ini' | 'pausa_fim' | 'pausas' | 'dias' | 'inicio' | 'intervalo'>, hoje: string) {
  const pausado = (d: string) => (!!r.pausa_ini && !!r.pausa_fim && d >= r.pausa_ini && d <= r.pausa_fim)
    || (r.pausas ?? []).some((p) => d >= p.ini && d <= p.fim);
  if (!util(hoje) || pausado(hoje)) return false;
  if (r.freq === 'diaria') return !r.dias?.length || r.dias.includes(diaSemana(hoje));
  if (r.freq === 'semanal') return diaSemana(hoje) === (r.dia_semana || 1);
  if (r.freq === 'dias_uteis') {
    // conta os dias úteis (fora das pausas) desde o início: repete a cada `intervalo`
    if (!r.inicio || hoje < r.inicio) return false;
    let n = 0;
    for (let d = r.inicio; d < hoje; d = addDays(d, 1)) if (util(d) && !pausado(d)) n++;
    return n % Math.max(1, r.intervalo || 10) === 0;
  }
  // quinzenal: o dia 1 ou 16 que caiu no recesso passa para o primeiro dia útil depois dele
  const ancora = `${hoje.slice(0, 8)}${Number(hoje.slice(8, 10)) >= 16 ? '16' : '01'}`;
  let d = proxUtil(ancora);
  while (pausado(d)) d = proxUtil(addDays(d, 1));
  return d === hoje;
}

/** Prazo da tarefa: repost e overview no mesmo dia; destaques em 2 dias úteis. */
export const prazoRotina = (r: Pick<Rotina, 'tipo'>, hoje: string) => (r.tipo === 'destaques' ? diasUteis(hoje, 2) : hoje);

const lista = (nomes: string[]) => nomes.map((n) => `• ${n}`).join('\n');

/** Segunda-feira: perguntar ao cliente se tem material novo (vídeo, foto) da semana ou do fim de semana. */
export const msgMaterial = (contato?: string | null) => {
  const nome = (contato ?? '').trim().split(/\s+/)[0];
  return `Oi${nome ? `, ${nome}` : ''}, tudo bem? 😊 Como foi o seu fim de semana? Foi bom?\n\nTeve alguma movimentação na semana passada ou no fim de semana? Gravou algum vídeo, tirou alguma foto? Se tiver material novo, me manda por aqui que a gente coloca na nossa grade de conteúdos.\n\nToda segunda-feira eu vou passar aqui para te perguntar isso, tá bom? 🤍`;
};

export const MSG_DESTAQUES = 'Oi, tudo bem? 😊 Passando para avisar que hoje a gente atualizou os seus destaques no Instagram com os stories mais recentes. Dá uma olhadinha! Qualquer coisa, estamos por aqui. 🤍';

/** Título e briefing de cada rotina. */
export function textoRotina(r: Pick<Rotina, 'tipo' | 'hora' | 'aviso'>, o: { pessoa: string; clientes: string[]; cliente?: string; pastas?: { nome: string; url: string }[] }) {
  if (r.tipo === 'sazonais') {
    const pastas = (o.pastas ?? []).filter((p) => p.url);
    return {
      titulo: `Conteúdos sazonais não publicados · ${o.clientes.join(' e ')}`,
      descricao: [
        `Oi, ${o.pessoa}! Dia sim, dia não (segunda, quarta e sexta), faça o levantamento dos conteúdos sazonais que estão no Drive e ainda não foram publicados no Instagram. Prazo: hoje, até as 15h.`,
        pastas.length ? `Pasta:\n${pastas.map((p) => `• ${p.nome}: ${p.url}`).join('\n')}` : 'Pasta: a pasta do Drive do cliente.',
        'O que fazer:\n1. Abra a pasta e mapeie só os conteúdos sazonais: eventos, datas comemorativas e o que é bom postar logo.\n2. Confira no Instagram quais deles ainda não foram postados.\n3. Veja se cada um ainda faz sentido publicar (a data já passou? o assunto perdeu o timing?).\n4. Organize num documento (Google Docs), com o link de cada conteúdo.\n5. Escreva uma legenda para cada um, respeitando o posicionamento e a comunicação da marca.',
        'Quando terminar, clique em Feito e cole o link do documento: a demanda vai sozinha para a Renata direcionar a edição (Letícia ou Brenda). Depois de editado, volta para a Renata enviar para o cliente aprovar pelo Aprova.',
        'O Aprova confere a pasta antes de criar esta demanda: os vídeos que chegaram desde a última vez vêm listados no fim. Nos dias sem vídeo novo, a demanda já vem concluída. Se mesmo assim não tiver nada para postar, clique em "Sem vídeos novos".',
      ].join('\n\n'),
    };
  }
  if (r.tipo === 'tiktok') {
    return {
      titulo: `Subir no TikTok os posts do feed · ${o.clientes.join(', ')}`,
      descricao: [
        `Oi, ${o.pessoa}! A cada 10 dias úteis, leve para o TikTok os posts do feed que combinam com o TikTok.`,
        `Clientes:\n${lista(o.clientes)}`,
        'O que fazer, em cada cliente:\n1. Veja os posts que foram para o feed do Instagram desde a última vez (últimos 10 dias úteis).\n2. Escolha os que **mais combinam com o TikTok**: vídeo satisfatório, antes e depois, texto na tela, resultado bonito (ex.: mulher com um loiro bonito).\n3. Suba esses no TikTok do cliente.',
        'Amanhã chega a outra parte: olhar o Drive dos mesmos clientes atrás de vídeos para editar no formato do TikTok.',
        'Quando terminar, clique em Feito. Se nenhum post combinar com o TikTok, clique em **"Nada novo para o TikTok"**.',
      ].join('\n\n'),
    };
  }
  if (r.tipo === 'tiktok_drive') {
    const pastas = o.pastas ?? [];
    return {
      titulo: `Vídeos do Drive para o TikTok · ${o.clientes.join(', ')}`,
      descricao: [
        `Oi, ${o.pessoa}! Ontem foi a vez de subir os posts do feed no TikTok. Hoje, olhe o Drive dos clientes atrás de vídeos que dão para editar no formato do TikTok.`,
        `Pastas:\n${pastas.map((p) => `• ${p.nome}: ${p.url || 'a pasta não está cadastrada no Aprova, use a do Drive da agência'}`).join('\n')}`,
        'Que vídeo serve: **não precisa ser novo**. Vídeo satisfatório, antes e depois, vídeo com texto na tela, resultado bonito (ex.: mulher com um loiro bonito, como os vários que temos do João).',
        'O que fazer:\n1. Mapeie esses vídeos e coloque num documento (Google Docs), separado por cliente, com o link de cada vídeo.\n2. No documento, escreva o direcionamento da edição: **edição bem simples, no formato do TikTok, com texto na tela** (ex.: escrito "Mooca").\n3. Clique em **"Pedir edição para a Brenda"** e cole o link do documento.',
        'Quando mandar para a Brenda, clique em Feito. Se não tiver nada para o TikTok nas pastas, clique em **"Nada novo para o TikTok"**.',
      ].join('\n\n'),
    };
  }
  if (r.tipo === 'material') {
    return {
      titulo: `Perguntar o material novo da semana · ${o.cliente ?? 'cliente'}`,
      descricao: [
        `Oi, ${o.pessoa}! Toda segunda, no começo do expediente, pergunte para ${o.cliente ?? 'o cliente'} como foi o fim de semana e se tem material novo (vídeo, foto) da semana passada ou do fim de semana, para entrar na nossa grade de conteúdos.`,
        'A mensagem está pronta logo abaixo (dá para mudar antes). Toque em "Enviar no WhatsApp" e, depois de mandar, clique em Feito.',
        'Se o cliente mandar material, coloque na pasta do Drive dele e avise a Renata.',
      ].join('\n\n'),
    };
  }
  if (r.tipo === 'material_direcionar') {
    return {
      titulo: `Direcionar o material novo da semana · ${o.clientes.join(', ')}`,
      descricao: [
        `Oi, ${o.pessoa}! Ontem (segunda) você perguntou aos clientes se tinham material novo. Hoje é o dia de transformar o que eles mandaram em conteúdo, para nada se perder.`,
        `Clientes:\n${lista(o.clientes)}`,
        'O que fazer, em cada cliente que mandou material:\n1. Veja o que chegou (fotos, vídeos, novidades do fim de semana). Ex.: a Vivi mandou material novo; a Ellen foi a uma festa e foi maquiada pelo Pedro.\n2. Se você consegue montar (stories, post simples, legenda), monte você mesma e direcione a arte para a Carol.\n3. Se precisa de roteiro ou copy mais elaborada, direcione para a Renata. Se a Renata estiver com muita demanda, passe para a Carol.\n4. Salve o material na pasta do Drive do cliente.',
        'Anote na conversa desta demanda o que chegou de cada cliente e para quem foi. Se nenhum cliente mandou nada, escreva "Nada novo" e clique em Feito.',
      ].join('\n\n'),
    };
  }
  if (r.tipo === 'drive') {
    const pastas = (o.pastas ?? []).filter((p) => p.url);
    return {
      titulo: `Conferir os vídeos novos no Drive · ${o.clientes.join(' e ')}`,
      descricao: [
        `Oi, ${o.pessoa}! Agora somos nós que editamos os vídeos do Felipe (Espaço Hi). Ele sobe os vídeos brutos na pasta do Drive. Dia sim, dia não (segunda, quarta e sexta), confira a pasta para a gente não perder o tempo dos vídeos.`,
        pastas.length ? `Pastas:\n${pastas.map((p) => `• ${p.nome}: ${p.url}`).join('\n')}` : 'Pasta: a pasta do Drive do cliente.',
        'O que fazer:\n1. Abra a pasta e veja os vídeos novos desde a última vez que você conferiu.\n2. Separe os que são prioridade: os que têm data (ex.: Natal, fim de ano, promoção, evento) e os que precisam sair logo.\n3. Clique em Feito e escreva em "O que foi feito" quais vídeos são prioridade (nome ou link do vídeo e para quando), para a edição entrar na fila.\n4. Se não tiver nada novo, é só clicar em Feito.',
        'Quando terminar, clique em Feito.',
      ].join('\n\n'),
    };
  }
  if (r.tipo === 'comentarios' || r.tipo === 'comentarios_2') {
    return {
      titulo: `Responder os comentários · ${o.clientes.join(', ')}`,
      descricao: [
        `Oi, ${o.pessoa}! Dia sim, dia não, responda os comentários dos posts dos clientes abaixo (os clientes se alternam: um dia uns, no outro os outros).`,
        `Clientes de hoje:\n${lista(o.clientes)}`,
        'Como fazer, em cada cliente:\n1. Abra o perfil no Instagram e veja os comentários dos posts desde a última vez.\n2. Responda todos, um por um.\n3. **Atenção ao tom de voz de cada cliente**: escreva como o cliente fala (jeito, palavras, emojis), não como a agência. Na dúvida, veja como as legendas do cliente são escritas.\n4. Comentário com reclamação, pergunta de preço ou algo delicado: não responda no impulso, chame a Kim.',
        'Quando terminar todos os clientes, clique em Feito.',
      ].join('\n\n'),
    };
  }
  if (r.tipo === 'marcacoes') {
    return {
      titulo: `Repostar os stories que marcam · ${o.clientes.join(', ')}`,
      descricao: [
        `Oi, ${o.pessoa}! Esta é uma demanda fixa: todo dia, reposte nos stories de cada perfil abaixo os stories em que ele foi marcado (clientes, parceiros, quem marcar o perfil).`,
        `Perfis:\n${lista(o.clientes)}`,
        'Como fazer, em cada perfil:\n1. Abra o Instagram do perfil e veja as mensagens/notificações de menção nos stories desde a última vez.\n2. Toque em "Adicionar ao seu story" em cada story que marcou o perfil e publique.\n3. Não deixe acumular: o que foi marcado no dia é repostado no mesmo dia.\n4. Se hoje ninguém marcou o perfil, reposte os stories que marcaram no dia anterior (os que ainda não foram repostados).\n5. Story que não combina com a marca (imagem ruim, fora do tom, algo delicado): não reposte e avise na conversa da demanda.',
        'Quando terminar todos os perfis, clique em Feito.',
      ].join('\n\n'),
    };
  }
  if (r.tipo === 'repost') {
    return {
      titulo: `Repostar nos stories · ${o.clientes.length} cliente${o.clientes.length === 1 ? '' : 's'}`,
      descricao: [
        `Oi, ${o.pessoa}! Esta é uma demanda fixa: todo dia, de segunda a sexta, reposte nos stories de cada cliente abaixo o último conteúdo que NÓS postamos no feed dele (Reels ou post). Pode fazer na hora que for melhor para você, do começo ao fim do expediente.${r.aviso ? ` Se ainda não tiver feito, às ${r.aviso.replace(':', 'h')} (30 minutos antes de terminar o seu expediente) chega um lembrete no seu WhatsApp.` : ''}`,
        `Clientes:\n${lista(o.clientes)}`,
        'Como fazer, em cada cliente:\n1. Abra o perfil do cliente no Instagram e veja o último Reels ou post que nós publicamos.\n2. Toque no avião de papel (compartilhar) → "Adicionar ao story" e publique nos stories do próprio cliente. Pode pôr um texto curto ou figurinha chamando para ver (ex.: "Post novo 👀", "Já viu esse?").\n3. Se esse mesmo post já foi repostado ontem, escolha o anterior: o mais antigo que ainda não foi repostado.\n4. Só reposte o que foi feito e postado por nós no perfil do cliente.',
        'Por que: o repost leva quem vê os stories para o post e aumenta o engajamento.',
        'Quando terminar todos os clientes, clique em Feito.',
      ].join('\n\n'),
    };
  }
  if (r.tipo === 'overview') {
    return {
      titulo: `Revisão dos perfis da semana · ${o.clientes.length} cliente${o.clientes.length === 1 ? '' : 's'}`,
      descricao: [
        `Oi, ${o.pessoa}! Toda segunda, faça um overview dos perfis abaixo para ver se está tudo certo.`,
        `Clientes:\n${lista(o.clientes)}`,
        'O que olhar em cada perfil:\n• Destaques: estão atualizados, com os stories recentes?\n• Capas dos destaques: estão no padrão e atualizadas?\n• Bio, foto e link: certos e funcionando?\n• Feed: os posts saíram certinho, sem nada faltando ou fora do lugar?',
        'Achou algo para arrumar? Peça em Demandas → Nova demanda → Alteração no perfil, ou avise no grupo. Quando terminar, clique em Feito.',
      ].join('\n\n'),
    };
  }
  return {
    titulo: `Atualizar os destaques · ${o.cliente ?? 'cliente'}`,
    descricao: [
      `Oi, ${o.pessoa}! A cada 15 dias, atualize os destaques do Instagram de ${o.cliente ?? 'o cliente'}.`,
      '1. Veja os stories postados nos últimos 15 dias.\n2. Coloque nos destaques certos os que valem ficar: procedimentos, resultados, depoimentos, novidades e promoções que ainda valem.\n3. Tire dos destaques o que venceu (promoção que acabou, data que já passou).\n4. Confira as capas dos destaques. Se precisar de capa nova, peça uma arte em Nova demanda.',
      'Quando terminar, clique em Feito: aparece a mensagem pronta para avisar o cliente no WhatsApp.',
    ].join('\n\n'),
  };
}
