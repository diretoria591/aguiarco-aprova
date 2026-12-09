/* Briefing Estratégico da Aguiar&Co (cliente novo). Usado na página do cliente, no Aprova e no Google Doc. */

export type BriefingQuestion = {
  id: string;
  label: string;
  hint?: string;
  /** short = uma linha; long = texto livre; single = escolha única; multi = várias opções. */
  kind: 'short' | 'long' | 'single' | 'multi';
  options?: string[];
  /** Mostra um campo "Outro" (guardado em `<id>_outro`). */
  other?: boolean;
  required?: boolean;
  /** Já vem preenchido com o cadastro do cliente. */
  prefill?: 'contact_name' | 'name' | 'instagram' | 'email' | 'whatsapp';
};
export type BriefingSection = { title: string; intro?: string; questions: BriefingQuestion[] };

/** Página de boas-vindas; {nome} vira o primeiro nome do contato. */
export const BRIEFING_WELCOME = {
  title: '✨ {nome}, boas-vindas ao seu Briefing Estratégico ✨',
  body: `Antes de começar, um recado importante 💬

Este briefing foi criado para pensarmos a sua marca não só no Instagram, mas de forma estratégica e sustentável 💡

Aqui não existem respostas certas ou erradas. Quanto mais clara e honesta você for nas respostas, mais assertivo, coerente e estratégico será todo o nosso planejamento.

Algumas perguntas podem fazer você pensar um pouco mais, e isso é ótimo ✨ Elas existem para alinhar:
• posicionamento
• objetivos reais
• conteúdo
• estética
• vendas

⚠️ Importante saber:
• Este briefing é a base oficial da estratégia
• Ele orienta decisões criativas, comerciais e de posicionamento
• Mudanças importantes depois do envio podem exigir ajustes na estratégia

👉 Dica importante: reserve um momento tranquilo, responda com calma e detalhe tudo o que achar relevante. Quanto mais você se entrega aqui, mais o Instagram passa a trabalhar ✨`,
};

export const BRIEFING_THANKS = {
  title: '✨ Briefing finalizado, {nome}!',
  body: `Obrigada por dedicar o seu tempo e atenção ao preenchimento deste briefing.

As informações compartilhadas aqui serão utilizadas como base estratégica para análise da marca, definição de posicionamento, planejamento de conteúdo, comunicação e decisões relacionadas ao Instagram. Quanto mais detalhadas e consistentes forem as respostas, mais alinhado e assertivo será todo o desenvolvimento do trabalho.

A partir deste material, iniciaremos a análise estratégica da marca. Caso seja necessário aprofundar algum ponto ou esclarecer informações, entraremos em contato.

Este briefing marca o início de um processo estruturado, pensado para crescimento, clareza e resultados.`,
};

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export const BRIEFING: BriefingSection[] = [
  {
    title: 'Sobre sua empresa',
    questions: [
      { id: 'nome_completo', label: 'Nome completo', kind: 'short', required: true, prefill: 'contact_name' },
      { id: 'marca', label: 'Nome da marca/negócio', kind: 'short', required: true, prefill: 'name' },
      { id: 'instagram', label: '@ do Instagram', kind: 'short', prefill: 'instagram' },
      { id: 'site', label: 'Tem site? Se sim, insira aqui', kind: 'short' },
      { id: 'equipe', label: 'Atua sozinha ou tem equipe? Se sim, quem faz o quê?', kind: 'long' },
      { id: 'email', label: 'E-mail', kind: 'short', prefill: 'email' },
      { id: 'telefone', label: 'Número para contato', kind: 'short', prefill: 'whatsapp' },
      { id: 'objetivo', label: 'Qual é o seu objetivo com o Instagram hoje?', kind: 'single', required: true,
        options: ['Vender mais', 'Ser mais reconhecida(o)', 'Atrair parceria', 'Fortalecer a minha marca'] },
      { id: 'historia', label: 'Conte a história da marca', kind: 'long' },
      { id: 'seis_meses', label: 'Se o Instagram funcionasse perfeitamente, o que mudaria no seu negócio em 6 meses?', kind: 'long' },
      { id: 'gera_vendas', label: 'Hoje, o Instagram gera vendas?', kind: 'single',
        options: ['Sim, de forma previsível', 'Às vezes', 'Não gera vendas'] },
      { id: 'por_que_nao', label: 'Se não gera, por que você acredita que isso acontece?', kind: 'long' },
    ],
  },
  {
    title: 'Cliente ideal',
    intro: `Respire fundo e leia com atenção.

Aqui, não estamos falando de quem te segue ou de quem curte suas publicações. Estamos falando de quem paga (ou deveria pagar) pelo seu produto ou serviço ✨`,
    questions: [
      { id: 'cliente_ideal', label: 'Quem é o seu cliente ideal? Coloque aqui: a idade, a profissão, o nível financeiro, a principal dor e o principal desejo.', kind: 'long', required: true,
        hint: `Pense em quem realmente compra, valoriza o seu trabalho e tem perfil para o seu negócio hoje. Exemplos:
• Idade: 25 a 35 anos | 30 a 45 anos | acima de 40
• Profissão: empresária do setor de estética | médica | dona de loja física | prestadora de serviços | executiva | autônoma
• Quem realmente compra: consegue investir mensalmente no seu serviço | compra produtos premium | busca soluções mais acessíveis | decide pelo valor, não só pelo preço
• Principal dor: falta de posicionamento | dificuldade em vender | pouca autoridade | Instagram não gera retorno | excesso de concorrência
• Principal desejo: vender com constância | ser reconhecida como referência | atrair clientes certos | profissionalizar o negócio | crescer com previsibilidade
👉 Quanto mais específica for a resposta, mais clara, estratégica e assertiva será toda a comunicação depois.` },
      { id: 'fala_com', label: 'O seu conteúdo hoje fala mais com você ou com quem você quer vender? Explique', kind: 'long' },
      { id: 'percebida_desejo', label: 'Como a marca deseja ser percebida?', hint: 'Ex.: premium, acessível, técnica, moderna, inovadora', kind: 'long' },
      { id: 'percebida_hoje', label: 'Como acredita que a marca é percebida hoje?', kind: 'long' },
    ],
  },
  {
    title: 'Concorrência e referências',
    intro: `🔎 Por que esta etapa é importante?

Esta parte não é para comparar a marca com outras nem para copiar estratégias prontas. Analisar concorrência e referências serve para:
• entender o posicionamento do mercado
• identificar oportunidades de diferenciação
• evitar erros já cometidos por outras marcas
• alinhar expectativas estéticas e estratégicas`,
    questions: [
      { id: 'concorrentes', label: 'Principais concorrentes', kind: 'long' },
      { id: 'concorrentes_ig', label: '@ do Instagram de cada concorrente', kind: 'long' },
      { id: 'fazem_bem', label: 'O que fazem bem? (cada um)', kind: 'long' },
      { id: 'nao_faria', label: 'O que a sua marca não faria igual?', kind: 'long' },
      { id: 'fazem_diferente', label: 'O que fazem diferente de você?', kind: 'long' },
      { id: 'referencias', label: 'Agora, liste marcas que servem como referência para você (mesmo fora do nicho)', kind: 'long' },
    ],
  },
  {
    title: 'Identidade visual e estética',
    intro: 'Esta etapa serve para alinhar a aparência da marca com o posicionamento que ela deseja transmitir. A identidade visual influencia diretamente a percepção de valor, profissionalismo e confiança. Aqui, o objetivo não é apenas "gostar" de uma estética, mas garantir coerência entre cores, estilo, composição e o público que a marca pretende atrair. As referências visuais ajudam a entender o nível de sofisticação, a linguagem estética e o tipo de comunicação visual que faz sentido para o negócio.',
    questions: [
      { id: 'estilo', label: 'Estilo visual desejado', kind: 'multi', options: ['Minimalista', 'Sofisticado', 'Clean', 'Criativo', 'Editorial', 'Comercial'] },
      { id: 'cores', label: 'Coloque aqui as cores principais da marca', kind: 'short' },
      { id: 'identidade_link', label: 'Link da identidade visual da marca (se houver)', kind: 'short' },
      { id: 'manual_link', label: 'Link do manual da marca (se houver)', kind: 'short' },
      { id: 'cores_evitar', label: 'Cores que devem ser evitadas', kind: 'short' },
      { id: 'feed', label: 'Tipo de feed desejado', kind: 'multi', options: ['Organizado', 'Espontâneo', 'Editorial', 'Conversacional'] },
      { id: 'perfis_beleza', label: 'Envie links de perfis que você gosta pela beleza', kind: 'long' },
      { id: 'conteudos', label: 'Tipos de conteúdo prioritários', kind: 'multi', other: true,
        options: ['Educacional', 'Institucional', 'Bastidores', 'Provas sociais', 'Conteúdo de vendas'] },
      { id: 'tom', label: 'Tom de comunicação da marca', kind: 'multi', other: true, options: ['Formal', 'Próximo', 'Técnico'] },
      { id: 'nao_abordar', label: 'Existe algum assunto que a marca não deve abordar? Se sim, qual?', kind: 'long' },
    ],
  },
  {
    title: 'Processos, rotinas e execução',
    intro: 'Esta etapa tem como objetivo compreender a estrutura operacional da marca e como a execução acontece no dia a dia. Entender processos, rotinas, responsáveis e limitações é essencial para criar uma estratégia que seja viável, consistente e sustentável. Aqui analisamos quem executa, quais recursos estão disponíveis, como os conteúdos são produzidos e quais são as restrições operacionais. Uma boa estratégia não depende apenas de boas ideias, mas da capacidade real da marca de executar o que foi planejado com qualidade e constância.',
    questions: [
      { id: 'responsavel', label: 'Quem será responsável pelo Instagram? Por aprovar os conteúdos e campanhas?', hint: 'Insira o nome e o número.', kind: 'long', required: true },
      { id: 'materiais', label: 'A marca possui materiais próprios (fotos, vídeos, banco de imagens)? Em caso positivo, coloque o link aqui', kind: 'long' },
    ],
  },
  {
    title: 'Ações previstas para o ano',
    intro: 'Este bloco tem como objetivo mapear todas as ações estratégicas previstas para a marca ao longo do ano. Aqui entram lançamentos, campanhas, eventos, parcerias, promoções, expansões ou qualquer movimento relevante do negócio. Essas informações são essenciais para que o planejamento de conteúdo e comunicação seja alinhado ao calendário real da empresa, permitindo que o Instagram seja usado de forma estratégica, com antecedência, coerência e foco em resultados. Sem essa visão anual, o conteúdo tende a ser pontual, reativo e desconectado dos objetivos do negócio.',
    questions: MESES.map((m) => ({
      id: `mes_${m.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}`,
      label: m, hint: 'O que tem de programação, quando acontecerá e objetivo principal', kind: 'long' as const,
    })),
  },
  {
    title: 'Produtos e serviços',
    intro: 'Este espaço é dedicado ao mapeamento completo dos produtos e serviços da marca. O objetivo é entender o portfólio atual, os níveis de oferta, o ticket médio e quais soluções são prioritárias para o crescimento do negócio. Essas informações orientam decisões de comunicação, conteúdo, campanhas e foco de vendas, evitando que o Instagram divulgue tudo ao mesmo tempo sem uma estratégia clara. Identificar o produto ou serviço estratégico principal permite direcionar esforços para aquilo que realmente sustenta e impulsiona a marca no momento atual.',
    questions: [
      { id: 'portfolio', label: 'Liste aqui todos os seus serviços e/ou produtos (nome e preço)', kind: 'long', required: true },
      { id: 'prioridade', label: 'Qual deles é a prioridade de venda?', kind: 'long', required: true },
      { id: 'faltou', label: 'Nesse formulário, tem algo importante que não foi perguntado?', kind: 'long' },
    ],
  },
];

/** Briefing para quem tem várias marcas e um evento (ex.: marca pessoal + formações + congresso).
 *  Mais curto, para responder antes da primeira reunião. */
export const BRIEFING_MARCAS_EVENTO: BriefingSection[] = [
  {
    title: 'Você e as suas marcas',
    questions: [
      { id: 'nome_completo', label: 'Nome completo', kind: 'short', required: true, prefill: 'contact_name' },
      { id: 'email', label: 'E-mail', kind: 'short', prefill: 'email' },
      { id: 'marcas', label: 'Quais marcas e perfis vamos cuidar? Coloque o nome e o @ de cada um', kind: 'long', required: true,
        hint: 'Ex.: sua marca pessoal, a marca das formações, o perfil do evento, uma marca de produtos que ainda vai nascer.' },
      { id: 'objetivo_marcas', label: 'Qual é o objetivo principal de cada marca em 2027?', kind: 'long', required: true,
        hint: 'Ex.: marca pessoal = autoridade e convites para palestras; formações = vender turmas; evento = vender ingressos.' },
      { id: 'conexao', label: 'Como as marcas se conectam? O que cada uma fala e o que não deve falar, para o público não confundir?', kind: 'long' },
      { id: 'site', label: 'Sites ou páginas que já existem (de cada marca)', kind: 'long' },
      { id: 'equipe', label: 'Quem faz parte da sua equipe hoje e quem faz o quê?', kind: 'long',
        hint: 'Inclua parceiros como programador, designer, assessoria ou outra agência.' },
    ],
  },
  {
    title: 'Público e posicionamento',
    questions: [
      { id: 'cliente_ideal', label: 'Quem é o público de cada marca? Idade, profissão, principal dor e principal desejo.', kind: 'long', required: true,
        hint: 'Se uma marca fala com dois públicos (por exemplo, pacientes e profissionais), descreva os dois.' },
      { id: 'percebida_desejo', label: 'Como cada marca deseja ser percebida?', hint: 'Ex.: premium, acolhedora, técnica, médica, moderna', kind: 'long' },
      { id: 'referencias', label: 'Marcas ou perfis que você usa como referência (mesmo fora do nicho) e o que admira em cada um', kind: 'long' },
      { id: 'concorrentes', label: 'Principais concorrentes (com @) e o que eles fazem bem', kind: 'long' },
      { id: 'nao_abordar', label: 'Existe algum assunto que as marcas não devem abordar? Se sim, qual?', kind: 'long' },
    ],
  },
  {
    title: 'O evento',
    intro: 'Estas respostas são a base do planejamento de lançamento e de vendas do evento. Se ainda não tiver alguma definição, escreva o que já sabe ou "a definir".',
    questions: [
      { id: 'evento_nome', label: 'Nome oficial do evento', kind: 'short', required: true },
      { id: 'evento_quando', label: 'Data, cidade e local', kind: 'short', required: true },
      { id: 'evento_formato', label: 'Formato', kind: 'single', options: ['Presencial', 'Online', 'Híbrido'] },
      { id: 'evento_edicao', label: 'É a primeira edição? Se não, como foram as anteriores?', kind: 'long' },
      { id: 'evento_publico', label: 'Para quem é o evento?', kind: 'multi', other: true, options: ['Pacientes / público final', 'Profissionais'] },
      { id: 'evento_publico_qtd', label: 'Quantas pessoas você espera?', kind: 'short' },
      { id: 'evento_ingressos', label: 'Ingressos: lotes, preços, quando abre a venda e por onde se compra', kind: 'long', required: true },
      { id: 'evento_meta', label: 'Qual é a meta do evento? (ingressos vendidos, faturamento, outra)', kind: 'long' },
      { id: 'evento_palestrantes', label: 'Palestrantes e convidados já confirmados', kind: 'long' },
      { id: 'evento_patrocinio', label: 'Vai ter patrocinadores ou expositores? Já existem ou precisamos buscar?', kind: 'long' },
      { id: 'evento_lancamento', label: 'Quando o evento deve ser anunciado e quais são as datas importantes até lá?', kind: 'long', required: true },
      { id: 'evento_pagina', label: 'Já existe site ou página de vendas do evento? O que já está pronto e quem fez?', kind: 'long' },
    ],
  },
  {
    title: 'Formações, produtos e serviços',
    questions: [
      { id: 'portfolio', label: 'Liste as formações, cursos, serviços e produtos de cada marca (nome, formato e preço)', kind: 'long', required: true },
      { id: 'turmas', label: 'Datas das turmas previstas para 2027 e número de vagas', kind: 'long' },
      { id: 'diferencial', label: 'Qual é o diferencial do seu método ou dos seus produtos?', kind: 'long' },
      { id: 'prioridade', label: 'O que é prioridade de venda agora?', kind: 'long', required: true },
      { id: 'produtos_futuros', label: 'Produtos que ainda vão ser lançados: o que são, quando chegam e em qual marca entram', kind: 'long' },
    ],
  },
  {
    title: 'Agenda e canais',
    questions: [
      { id: 'agenda', label: 'Agenda de palestras, viagens e eventos de 2027 que já está definida', kind: 'long',
        hint: 'Se preferir, compartilhe a sua agenda do Google com a gente e escreva aqui só o que for mais importante.' },
      { id: 'palestras', label: 'Temas das suas palestras e quem você quer que te contrate', kind: 'long' },
      { id: 'paises', label: 'Quer crescer em outros países? Quais e em que idiomas?', kind: 'long' },
      { id: 'canais', label: 'Em quais canais as marcas estão ou devem estar?', kind: 'multi', other: true,
        options: ['Instagram', 'TikTok', 'TikTok Shop', 'YouTube', 'LinkedIn', 'Site / Google'] },
      { id: 'trafego', label: 'Existe verba para anúncios (tráfego pago)? Quanto por mês e para qual marca?', kind: 'long' },
    ],
  },
  {
    title: 'Identidade visual e materiais',
    questions: [
      { id: 'cores', label: 'Cores de cada marca e cores que devem ser evitadas', kind: 'long' },
      { id: 'estilo', label: 'Estilo visual desejado', kind: 'multi', options: ['Minimalista', 'Sofisticado', 'Clean', 'Criativo', 'Editorial', 'Comercial'] },
      { id: 'identidade_link', label: 'Links da identidade visual, logo, manual ou media kit de cada marca', kind: 'long' },
      { id: 'materiais', label: 'Fotos, vídeos e materiais que já existem (coloque o link)', kind: 'long' },
    ],
  },
  {
    title: 'Aprovação e decisões',
    questions: [
      { id: 'responsavel', label: 'Quem aprova os conteúdos e as campanhas de cada marca?', hint: 'Insira o nome e o número.', kind: 'long', required: true },
      { id: 'decisores', label: 'Mais alguém participa das decisões (sócios, parceiros, investidores)? Quem e em quê?', kind: 'long' },
      { id: 'acessos', label: 'Quem tem acesso às contas hoje (Instagram, TikTok, Meta, site)?', kind: 'long' },
      { id: 'faltou', label: 'Tem algo importante que não foi perguntado?', kind: 'long' },
    ],
  },
];

export type BriefingModelo = 'padrao' | 'marcas_evento';

export const BRIEFING_MODELOS: Record<BriefingModelo, {
  label: string; hint: string; sections: BriefingSection[]; welcome: { title: string; body: string };
}> = {
  padrao: {
    label: 'Padrão',
    hint: 'Briefing Estratégico de sempre: uma marca, foco no Instagram.',
    sections: BRIEFING,
    welcome: BRIEFING_WELCOME,
  },
  marcas_evento: {
    label: 'Várias marcas + evento',
    hint: 'Para quem tem mais de uma marca e um evento para lançar. Mais curto, para responder antes da primeira reunião.',
    sections: BRIEFING_MARCAS_EVENTO,
    welcome: {
      title: '✨ {nome}, boas-vindas ao seu Briefing Estratégico ✨',
      body: `Antes da nossa reunião, queremos entender as suas marcas, o evento e o que é prioridade agora 💬

Com estas respostas, entramos na conversa já sabendo datas, metas, preços e quem decide o quê, e usamos o tempo juntas para pensar a estratégia ✨

👉 Não precisa ter tudo definido. Se algo ainda estiver em aberto, escreva o que já sabe ou "a definir". O que você digitar fica salvo neste aparelho até enviar.`,
    },
  },
};

/** Modelo do briefing do cliente (padrão quando não houver). */
export function briefingDe(modelo?: string | null) {
  return BRIEFING_MODELOS[modelo && Object.hasOwn(BRIEFING_MODELOS, modelo) ? (modelo as BriefingModelo) : 'padrao'];
}

export const BRIEFING_QUESTIONS = BRIEFING.flatMap((s) => s.questions);
export type BriefingAnswers = Record<string, string | string[]>;

/** Resposta em texto (listas viram "a, b"; o campo "Outro" entra junto). */
export function answerFor(a: BriefingAnswers, q: BriefingQuestion): string {
  const v = a[q.id];
  const base = Array.isArray(v) ? v.filter(Boolean).join(', ') : (v ?? '').trim();
  const other = q.other ? String(a[`${q.id}_outro`] ?? '').trim() : '';
  return [base, other && `Outro: ${other}`].filter(Boolean).join(', ');
}
export const answerText = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v.join(', ') : (v ?? '').trim();

export const personalize = (s: string, nome: string) => s.replaceAll('{nome}', nome);
