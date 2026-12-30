/*
 * Modelos de mensagem do WhatsApp do Aprova (cadastrados na Meta, categoria "Utilidade", pt_BR).
 * Mensagem que o Aprova inicia só pode sair num modelo aprovado. Regras da Meta: variável não
 * pode abrir nem fechar o texto e não pode ter quebra de linha (por isso as listas usam " · ").
 * Para cadastrar: scripts/whatsapp-modelos.mjs (lê este arquivo).
 */

export type Modelo = { nome: string; texto: string; exemplo: string[]; /** botões de resposta rápida (o Aprova recebe o clique no webhook) */ botoes?: string[]; /** rodapé cinza da mensagem (até 60 caracteres) */ rodape?: string };

export const MODELOS = {
  demanda_urgente: {
    nome: 'aprova_demanda_urgente_v2',
    texto: 'Oi, {{1}}! 🚨\n\nChegou uma *demanda urgente* para você: {{2}}.\n\nPrazo: {{3}}.\n\nAbra no Aprova para ver os detalhes: {{4}}\n\nAviso automático do Aprova.',
    exemplo: ['Duda', 'Arte do feriado · Espaço Hi', 'hoje', 'https://aguiarco-aprova.vercel.app/dashboard/demandas'],
  },
  alteracoes_dia: {
    nome: 'aprova_alteracoes_do_dia_v2',
    texto: 'Oi, {{1}}!\n\n*Pedidos de alteração dos clientes hoje:* {{2}}.\n\nVeja tudo no Aprova: {{3}}\n\nAviso automático do Aprova.',
    exemplo: ['Carol', 'Valéria Bichara em 5 posts · Espaço Hi em 2 posts', 'https://aguiarco-aprova.vercel.app/dashboard/alteracoes'],
  },
  radar_parado: {
    nome: 'aprova_radar_pontos_5_v2',
    texto: 'Oi, {{1}}! 📡\n\nO aviso do radar "{{2}}" ainda está aberto.\n\nSe você não resolver (ou marcar "tô ciente") até o fim do dia, *perde 5 pontos* no ranking.\n\nAbra no Aprova: {{3}}\n\nAviso automático do Aprova.',
    exemplo: ['Duda', 'Conferir os destaques da VN Concept', 'https://aguiarco-aprova.vercel.app/dashboard'],
  },
  nao_agendado: {
    nome: 'aprova_post_nao_agendado_v2',
    texto: 'Oi, {{1}}!\n\n*Posts aprovados para hoje que ainda não foram agendados:* {{2}}.\n\nFila de agendamento: {{3}}\n\nAviso automático do Aprova.',
    exemplo: ['Carol', 'Espaço Hi (2) · Ellen Amadi (1)', 'https://aguiarco-aprova.vercel.app/dashboard/agendamento'],
  },
  cliente_aprovar: {
    nome: 'aprova_conteudo_para_aprovar_v2',
    texto: 'Oi, {{1}}! 🤍\n\nA equipe da Aguiar&Co enviou {{2}} para você aprovar.\n\nÉ só abrir o link e aprovar ou pedir ajustes: {{3}}\n\nQualquer dúvida, é só chamar a gente.',
    exemplo: ['Valéria', '6 conteúdos novos', 'https://aguiarco-aprova.vercel.app/aprovar/abc123'],
  },
  cliente_aprovar_v3: {
    nome: 'aprova_conteudo_para_aprovar_v3',
    texto: 'Oi, {{1}}! 🤍\n\nA equipe da Aguiar&Co enviou {{2}} para você aprovar.\n\nÉ só abrir o link e aprovar ou pedir ajustes: {{3}}\n\n*Lembrando:* aprovações e alterações pedidas dentro da plataforma chegam automaticamente para toda a equipe. Pelo WhatsApp, o processo é mais lento e pode demorar mais.\n\nQualquer dúvida, é só chamar a gente.',
    exemplo: ['Valéria', '6 conteúdos novos', 'https://aguiarco-aprova.vercel.app/aprovar/abc123'],
  },
  contrato_assinar: {
    nome: 'aprova_contrato_assinar_v1',
    texto: 'Oi, {{1}}! 🤍\n\nO contrato da *{{2}}* com a Aguiar&Co está pronto para assinatura.\n\nÉ só abrir o link, conferir e assinar: {{3}}\n\nQualquer dúvida, é só chamar a gente.\n\nEquipe Aguiar&Co',
    exemplo: ['Valéria', 'Valéria Bichara Estética', 'https://app.zapsign.com.br/verificar/abc123'],
  },
  contrato_lembrete: {
    nome: 'aprova_contrato_lembrete_v1',
    texto: 'Oi, {{1}}!\n\nPassando para lembrar que o contrato da *{{2}}* com a Aguiar&Co ainda está esperando a sua assinatura.\n\nPara não atrasar o início dos trabalhos, é só abrir: {{3}}\n\nObrigada! Equipe Aguiar&Co',
    exemplo: ['Valéria', 'Valéria Bichara Estética', 'https://app.zapsign.com.br/verificar/abc123'],
  },
  // clientes, com o rodapé "não responda" (pedido da Kim: clientes começaram a responder o número do Aprova)
  cliente_boas_vindas: {
    nome: 'aprova_assistente_boas_vindas_v1',
    texto: 'Oi, {{1}}! 🤍\n\nEu sou o Gui, o assistente virtual da Aguiar&Co.\n\nA partir de agora, é por este número que você vai receber os avisos da {{2}}:\n\n✔️ Conteúdos novos para aprovar no Aprova\n✔️ Captações de conteúdo agendadas\n✔️ Lembretes de reunião\n✔️ Lembretes quando precisarmos de uma resposta sua\n\nSalve este contato para não perder nenhum aviso.\n\nDúvidas? Fale com a gente no grupo ou no WhatsApp da agência.',
    exemplo: ['Valéria', 'sua conta com a Aguiar&Co'],
    rodape: 'Aviso automático do Aprova. Não responda esta mensagem.',
  },
  cliente_aprovar_v4: {
    nome: 'aprova_conteudo_para_aprovar_v4',
    texto: 'Oi, {{1}}! 🤍\n\nA equipe da Aguiar&Co enviou {{2}} para você aprovar.\n\nÉ só abrir o link e aprovar ou pedir ajustes: {{3}}\n\n*Lembrando:* aprovações e alterações pedidas dentro da plataforma chegam automaticamente para toda a equipe. Pelo WhatsApp, o processo é mais lento e pode demorar mais.\n\nDúvidas? Fale com a gente no grupo ou no WhatsApp da agência.',
    exemplo: ['Valéria', '6 conteúdos novos', 'https://aguiarco-aprova.vercel.app/aprovar/abc123'],
    rodape: 'Aviso automático do Aprova. Não responda esta mensagem.',
  },
  // mesmo número com várias contas (ex.: a Vivi): um aviso só, um parágrafo por conta (2, 3 ou 4 contas)
  cliente_aprovar_contas2: {
    nome: 'aprova_conteudo_contas2_v1',
    texto: 'Oi, {{1}}! 🤍\n\nA equipe da Aguiar&Co enviou {{2}} para você aprovar.\n\nÉ só abrir o link de cada conta e aprovar ou pedir ajustes:\n\n{{3}}\n\n{{4}}\n\n*Lembrando:* aprovações e alterações pedidas dentro da plataforma chegam automaticamente para toda a equipe. Pelo WhatsApp, o processo é mais lento e pode demorar mais.\n\nDúvidas? Fale com a gente no grupo ou no WhatsApp da agência.',
    exemplo: ['Vivi', '7 conteúdos novos', 'Neu Professional (3 conteúdos): https://aguiarco-aprova.vercel.app/aprovar/abc123', 'VN Concept (2 conteúdos): https://aguiarco-aprova.vercel.app/aprovar/def456'],
    rodape: 'Aviso automático do Aprova. Não responda esta mensagem.',
  },
  cliente_lembrete_contas2: {
    nome: 'aprova_lembrete_contas2_v1',
    texto: 'Oi, {{1}}!\n\nPassando para lembrar que {{2}} esperando a sua aprovação.\n\nPara não atrasar as publicações, é só abrir o link de cada conta:\n\n{{3}}\n\n{{4}}\n\nDúvidas? Fale com a gente no grupo ou no WhatsApp da agência.',
    exemplo: ['Vivi', '5 conteúdos estão', 'Neu Professional (3 conteúdos): https://aguiarco-aprova.vercel.app/aprovar/abc123', 'VN Concept (2 conteúdos): https://aguiarco-aprova.vercel.app/aprovar/def456'],
    rodape: 'Aviso automático do Aprova. Não responda esta mensagem.',
  },
  cliente_aprovar_contas3: {
    nome: 'aprova_conteudo_contas3_v1',
    texto: 'Oi, {{1}}! 🤍\n\nA equipe da Aguiar&Co enviou {{2}} para você aprovar.\n\nÉ só abrir o link de cada conta e aprovar ou pedir ajustes:\n\n{{3}}\n\n{{4}}\n\n{{5}}\n\n*Lembrando:* aprovações e alterações pedidas dentro da plataforma chegam automaticamente para toda a equipe. Pelo WhatsApp, o processo é mais lento e pode demorar mais.\n\nDúvidas? Fale com a gente no grupo ou no WhatsApp da agência.',
    exemplo: ['Vivi', '7 conteúdos novos', 'Neu Professional (3 conteúdos): https://aguiarco-aprova.vercel.app/aprovar/abc123', 'VN Concept (2 conteúdos): https://aguiarco-aprova.vercel.app/aprovar/def456', 'Mega Hair (1 conteúdo): https://aguiarco-aprova.vercel.app/aprovar/ghi789'],
    rodape: 'Aviso automático do Aprova. Não responda esta mensagem.',
  },
  cliente_lembrete_contas3: {
    nome: 'aprova_lembrete_contas3_v1',
    texto: 'Oi, {{1}}!\n\nPassando para lembrar que {{2}} esperando a sua aprovação.\n\nPara não atrasar as publicações, é só abrir o link de cada conta:\n\n{{3}}\n\n{{4}}\n\n{{5}}\n\nDúvidas? Fale com a gente no grupo ou no WhatsApp da agência.',
    exemplo: ['Vivi', '5 conteúdos estão', 'Neu Professional (3 conteúdos): https://aguiarco-aprova.vercel.app/aprovar/abc123', 'VN Concept (2 conteúdos): https://aguiarco-aprova.vercel.app/aprovar/def456', 'Mega Hair (1 conteúdo): https://aguiarco-aprova.vercel.app/aprovar/ghi789'],
    rodape: 'Aviso automático do Aprova. Não responda esta mensagem.',
  },
  cliente_aprovar_contas4: {
    nome: 'aprova_conteudo_contas4_v1',
    texto: 'Oi, {{1}}! 🤍\n\nA equipe da Aguiar&Co enviou {{2}} para você aprovar.\n\nÉ só abrir o link de cada conta e aprovar ou pedir ajustes:\n\n{{3}}\n\n{{4}}\n\n{{5}}\n\n{{6}}\n\n*Lembrando:* aprovações e alterações pedidas dentro da plataforma chegam automaticamente para toda a equipe. Pelo WhatsApp, o processo é mais lento e pode demorar mais.\n\nDúvidas? Fale com a gente no grupo ou no WhatsApp da agência.',
    exemplo: ['Vivi', '7 conteúdos novos', 'Neu Professional (3 conteúdos): https://aguiarco-aprova.vercel.app/aprovar/abc123', 'VN Concept (2 conteúdos): https://aguiarco-aprova.vercel.app/aprovar/def456', 'Mega Hair (1 conteúdo): https://aguiarco-aprova.vercel.app/aprovar/ghi789', 'Viviane Neu (1 conteúdo): https://aguiarco-aprova.vercel.app/aprovar/jkl012'],
    rodape: 'Aviso automático do Aprova. Não responda esta mensagem.',
  },
  cliente_lembrete_contas4: {
    nome: 'aprova_lembrete_contas4_v1',
    texto: 'Oi, {{1}}!\n\nPassando para lembrar que {{2}} esperando a sua aprovação.\n\nPara não atrasar as publicações, é só abrir o link de cada conta:\n\n{{3}}\n\n{{4}}\n\n{{5}}\n\n{{6}}\n\nDúvidas? Fale com a gente no grupo ou no WhatsApp da agência.',
    exemplo: ['Vivi', '5 conteúdos estão', 'Neu Professional (3 conteúdos): https://aguiarco-aprova.vercel.app/aprovar/abc123', 'VN Concept (2 conteúdos): https://aguiarco-aprova.vercel.app/aprovar/def456', 'Mega Hair (1 conteúdo): https://aguiarco-aprova.vercel.app/aprovar/ghi789', 'Viviane Neu (1 conteúdo): https://aguiarco-aprova.vercel.app/aprovar/jkl012'],
    rodape: 'Aviso automático do Aprova. Não responda esta mensagem.',
  },
  cliente_lembrete_v3: {
    nome: 'aprova_lembrete_aprovacao_v3',
    texto: 'Oi, {{1}}!\n\nPassando para lembrar que {{2}} esperando a sua aprovação.\n\nPara não atrasar as publicações, é só abrir: {{3}}\n\nDúvidas? Fale com a gente no grupo ou no WhatsApp da agência.',
    exemplo: ['Valéria', '4 conteúdos estão', 'https://aguiarco-aprova.vercel.app/aprovar/abc123'],
    rodape: 'Aviso automático do Aprova. Não responda esta mensagem.',
  },
  agenda_confirmar_v3: {
    nome: 'aprova_confirmar_agenda_v3',
    texto: 'Oi, {{1}}! 🗓️\n\nPassando para confirmar {{2}} com a Aguiar&Co: *{{3}}*.\n\nOnde: {{4}}.\n\nToque em um dos botões abaixo para confirmar ou pedir outro horário.',
    exemplo: ['Ana', 'a reunião mensal', 'sexta, 15/01 às 14h (horário de Brasília)', 'online, https://meet.google.com/abc-defg-hij'],
    botoes: ['Confirmo', 'Preciso remarcar'],
    rodape: 'Aviso automático do Aprova. Responda pelos botões.',
  },
  contrato_assinar_v2: {
    nome: 'aprova_contrato_assinar_v2',
    texto: 'Oi, {{1}}! 🤍\n\nO contrato da *{{2}}* com a Aguiar&Co está pronto para assinatura.\n\nÉ só abrir o link, conferir e assinar: {{3}}\n\nDúvidas? Fale com a gente no grupo ou no WhatsApp da agência.',
    exemplo: ['Valéria', 'Valéria Bichara Estética', 'https://www.autentique.com.br/assinar/abc123'],
    rodape: 'Aviso automático do Aprova. Não responda esta mensagem.',
  },
  contrato_lembrete_v2: {
    nome: 'aprova_contrato_lembrete_v2',
    texto: 'Oi, {{1}}!\n\nPassando para lembrar que o contrato da *{{2}}* com a Aguiar&Co ainda está esperando a sua assinatura.\n\nPara não atrasar o início dos trabalhos, é só abrir: {{3}}\n\nDúvidas? Fale com a gente no grupo ou no WhatsApp da agência.',
    exemplo: ['Valéria', 'Valéria Bichara Estética', 'https://www.autentique.com.br/assinar/abc123'],
    rodape: 'Aviso automático do Aprova. Não responda esta mensagem.',
  },
  cliente_lembrete: {
    nome: 'aprova_lembrete_aprovacao_v2',
    texto: 'Oi, {{1}}!\n\nPassando para lembrar que {{2}} esperando a sua aprovação.\n\nPara não atrasar as publicações, é só abrir: {{3}}\n\nObrigada! Equipe Aguiar&Co',
    exemplo: ['Valéria', '4 conteúdos estão', 'https://aguiarco-aprova.vercel.app/aprovar/abc123'],
  },
  resposta: {
    nome: 'aprova_resposta_recebida_v2',
    texto: 'Oi, {{1}}!\n\n{{2}} escreveu no WhatsApp do Aprova:\n\n"{{3}}"\n\nResponda pelo WhatsApp da agência.\n\nAviso automático do Aprova.',
    exemplo: ['Kim', 'Valéria Bichara', 'Pode trocar a foto do post de quinta?'],
  },
  email_sem_resposta: {
    nome: 'aprova_email_sem_resposta_v2',
    texto: 'Oi, {{1}}! 📧\n\nO e-mail de {{2}} no projeto {{3}} está *sem resposta há {{4}}*.\n\nAssunto: {{5}}.\n\nVeja no Aprova: {{6}}\n\nSe já está resolvido, toque em "Estou ciente" e eu paro de avisar sobre ele.',
    exemplo: ['Kim', 'Ana (jah.company)', 'JAH Portugal', '26 horas', 'Aprovação do vídeo de lançamento', 'https://aguiarco-aprova.vercel.app/dashboard/projetos/jah'],
    botoes: ['Estou ciente'],
  },
  tarefa_projeto: {
    nome: 'aprova_lembrete_tarefa_v2',
    texto: 'Oi, {{1}}!\n\nLembrete do projeto {{2}}: *{{3}}*.\n\nPrazo: {{4}}.\n\nMe conte pelos botões abaixo como está, ou abra no Aprova: {{5}}\n\nAviso automático do Aprova. Ele se repete até a tarefa ser marcada como feita.',
    exemplo: ['Cintia', 'JAH Portugal', 'Relatório de sexta ao Rafael', 'hoje', 'https://aguiarco-aprova.vercel.app/dashboard/projetos/jah'],
    botoes: ['Tô fazendo', 'Feito'],
  },
  agenda_confirmar: {
    nome: 'aprova_confirmar_agenda_v2',
    texto: 'Oi, {{1}}! 🗓️\n\nPassando para confirmar {{2}} com a Aguiar&Co: *{{3}}*.\n\nOnde: {{4}}.\n\nToque em um dos botões abaixo para confirmar ou pedir outro horário.',
    exemplo: ['Ana', 'a reunião mensal', 'sexta, 15/01 às 14h (horário de Brasília)', 'online, https://meet.google.com/abc-defg-hij'],
    botoes: ['Confirmo', 'Preciso remarcar'],
  },
  agenda_atencao: {
    nome: 'aprova_agenda_atencao_v2',
    texto: 'Oi, {{1}}! ⚠️\n\nAtenção na agenda dos clientes: {{2}} de {{3}}, marcado para {{4}}.\n\nO que aconteceu: {{5}}.\n\nVeja todos os eventos e confirmações no Aprova: {{6}}\n\nAviso automático do Aprova, enviado só para quem marca as reuniões e captações.',
    exemplo: ['Kim', 'a reunião mensal', 'Espaço Hi', 'sexta, 15/01 às 14h (horário de Brasília)', 'O cliente pediu para remarcar. Combine um novo horário e mude o evento na agenda compartilhada', 'https://aguiarco-aprova.vercel.app/dashboard/agenda'],
  },
  agenda_equipe: {
    nome: 'aprova_agenda_equipe_v2',
    texto: 'Oi, {{1}}! 🗓️\n\nLembrete da agenda dos clientes: *amanhã tem {{2}} com {{3}}*, marcada para {{4}}.\n\nOnde vai ser: {{5}}.\n\nConfirmação do cliente: {{6}}.\n\nSe precisar de algo antes, fale com a Kim ou o João. Aviso automático do Aprova.',
    exemplo: ['Carol', 'a captação', 'Espaço Hi', 'sexta, 15/01 às 14h (horário de Brasília)', 'Rua da Mooca, 100', 'o cliente confirmou'],
  },
  agenda_como_marcar: {
    nome: 'aprova_agenda_como_marcar_v2',
    texto: 'Oi, {{1}}!\n\nA partir de agora é *obrigatório* marcar toda reunião mensal e toda captação na agenda compartilhada *Clientes* do Google, com o título "Reunião mensal · Nome do cliente" ou "Captação · Nome do cliente".\n\n*Importante:* aceite o convite da agenda Clientes que chegou no seu e-mail. Sem aceitar, ela não aparece no seu Google Agenda.\n\n*Por quê:* o Aprova só reconhece esse formato. Com ele, o cliente confirma pelo WhatsApp 3 dias antes, a Kim e o João são avisados se ele pedir para remarcar ou não responder, e quem participa recebe um lembrete 1 dia antes.\n\n*Como:* online, adicione o Google Meet. Presencial, coloque o endereço no Local. Convide quem da equipe vai participar.\n\nO passo a passo completo está no seu e-mail. Acompanhe tudo no Aprova: {{2}}\n\nAviso da Aguiar&Co.',
    exemplo: ['João', 'https://aguiarco-aprova.vercel.app/dashboard/agenda'],
  },
  // Kim: o que a equipe entregou (a cada 2 horas, só quando tem entrega nova)
  entregas_resumo: {
    nome: 'aprova_entregas_resumo_v1',
    texto: 'Oi, {{1}}! 📦\n\nResumo das entregas da equipe: {{2}}.\n\n{{3}}\n\nConfira no Aprova: {{4}}\n\nQualquer coisa, me chame.',
    exemplo: ['Kim', '5 entregas desde as 10h00', '*Renata* (2): roteiro de Priscila Alves; copy de Teresa Mello · *Carol* (2): arte de Ellen Amadi; arte de VN Concept · *Duda* (1): Direcionar o material novo da semana', 'https://aguiarco-aprova.vercel.app/dashboard/demandas'],
    rodape: 'Aviso automático do Aprova, a cada 2 horas.',
  },
  revisar_entregas: {
    nome: 'aprova_revisar_entregas_v2',
    texto: 'Oi, {{1}}! 👀\n\nRevisão das entregas, {{2}}.\n\n*{{3}}* esperando a sua revisão antes de ir para o cliente.\n\nA mais antiga: {{4}}.\n\nRevise no Aprova: {{5}}\n\nAviso automático do Aprova, enviado às 8h e às 17h enquanto houver entrega para revisar.',
    exemplo: ['João', 'início do expediente', '3 entregas (Espaço Hi Beleza 2 · Ellen Amadi 1)', 'Duda entregou a arte de Ellen Amadi, há 2 dias', 'https://aguiarco-aprova.vercel.app/dashboard/demandas?aba=conferir'],
  },
  demanda_cliente_fuso: {
    nome: 'aprova_demanda_cliente_fuso_v2',
    texto: 'Oi, {{1}}, tudo bem?\n\nVocê tem demanda em atraso ou para hoje de *{{2}}*: {{3}}.\n\nEntregue ainda nesta manhã, porque {{4}}.\n\n*Se você já concluiu:* marque como concluída no Aprova e mande mensagem para a cliente contando o que você entregou.\n\nAbra no Aprova: {{5}}\n\nAviso automático do Aprova, enviado às segundas de manhã enquanto houver demanda atrasada desse cliente.',
    exemplo: ['Brenda', 'Suzane Bressan', 'Stories da semana (prazo 18/12) · Carrossel de janeiro (prazo hoje)', 'a cliente está na Espanha e o fuso dela é 4 horas à frente do Brasil', 'https://aguiarco-aprova.vercel.app/dashboard/demandas'],
  },
  prioridade_europa: {
    nome: 'aprova_prioridade_europa_v1',
    texto: 'Oi, {{1}}! 🌍\n\nComece o dia pelos *clientes da Europa*:\n\n{{2}}\n\nEntregue e envie para a aprovação da cliente, porque elas estão em outro fuso (3 a 4 horas à frente do Brasil).\n\nPrazo: {{3}}.\n\nAbra no Aprova: {{4}}\n\nAviso automático do Aprova, enviado no início do seu expediente.',
    exemplo: ['Brenda', 'Suzane Bressan: 4 posts do perfil pessoal (prazo hoje) · Teresa Mello: Carrossel de janeiro (atrasada, era 21/12)', 'hoje', 'https://aguiarco-aprova.vercel.app/dashboard/demandas'],
    botoes: ['Tô fazendo', 'Feito'],
  },
  lembrete_ponto: {
    nome: 'aprova_lembrete_ponto_v2',
    texto: 'Oi, {{1}}! ⏰\n\nVocê ainda não bateu *{{2}}* de hoje no Aprova.\n\nSeu horário: {{3}}.\n\nÉ só abrir e bater o ponto: {{4}}\n\nSe hoje é folga ou você já combinou com a Kim, pode ignorar. Aviso automático do Aprova.',
    exemplo: ['Carol', 'o início do expediente', '13h às 19h', 'https://aguiarco-aprova.vercel.app/dashboard/ponto'],
  },
  ajuste_pedido: {
    nome: 'aprova_ajuste_pedido_v2',
    texto: 'Oi, {{1}}! ✏️\n\nVoltou para você com pedido de ajuste: {{2}}\n\nRecado: {{3}}\n\nAbra no Aprova para corrigir: {{4}}\n\nAviso automático do Aprova. Esse aviso não vai mais por e-mail, só por aqui.',
    exemplo: ['Carol', 'Carrossel de dezembro de Ellen Amadi', 'trocar a foto do slide 3 e revisar o texto da capa', 'https://aguiarco-aprova.vercel.app/dashboard/demandas'],
  },
  mensagens_sem_resposta: {
    nome: 'aprova_mensagens_sem_resposta_v2',
    texto: 'Oi, {{1}}! 💬\n\nTem mensagem esperando a sua resposta no Aprova há mais de 2 horas: {{2}}\n\nResponda por aqui: {{3}}\n\nAviso automático do Aprova. Esse aviso não vai mais por e-mail, só por aqui.',
    exemplo: ['Duda', 'Kim no projeto Franq (há 3h) · João na demanda Stories Oper Lead (há 2h)', 'https://aguiarco-aprova.vercel.app/dashboard'],
  },
  lembrete_parceiro: {
    nome: 'aprova_lembrete_parceiro_v1',
    texto: 'Olá, {{1}}, tudo bem? Aqui é a assistente da Aguiar&Co.\n\nPassando para lembrar: {{2}}.\n\nObrigada!',
    exemplo: ['Patrick', 'não se esqueça de dar ao João a sua devolutiva sobre o disparo de mensagens'],
  },
  lembrete_repost: {
    nome: 'aprova_lembrete_repost_v2',
    texto: 'Oi, {{1}}! 🔁\n\nFaltam 30 minutos para o fim do seu expediente e o repost de hoje ainda não foi marcado como feito.\n\nClientes: {{2}}.\n\nDá tempo: reposte nos stories o último post de cada cliente e toque em *Já repostei*, ou abra no Aprova: {{3}}\n\nAviso automático do Aprova, enviado só nos dias em que o repost ainda está aberto.',
    exemplo: ['Carol', 'Espaço Hi Beleza, Ellen Amadi e Oper Lead', 'https://aguiarco-aprova.vercel.app/dashboard/demandas'],
    botoes: ['Já repostei'],
  },
  // ---- níveis de mensagem (28/12): urgente só com post em risco; o resto em modelos próprios ----
  orientacao_equipe: {
    nome: 'aprova_orientacao_equipe_v1',
    texto: 'Oi, {{1}}! 💬\n\nUm combinado novo da Aguiar&Co sobre *{{2}}*:\n\n{{3}}\n\nVale a partir de {{4}}.\n\nQualquer dúvida, fale com a Kim.',
    exemplo: ['Renata', 'o grupo da Suzane Bressan', 'responda tudo o que a cliente mandar no grupo e, quando não for da sua parte, marque a pessoa responsável', 'hoje'],
  },
  demanda_nova: {
    nome: 'aprova_demanda_nova_v1',
    texto: 'Oi, {{1}}!\n\nChegou uma demanda nova para você: {{2}}, do cliente {{3}}.\n\nPrazo: {{4}}.\n\nDetalhes no Aprova: {{5}}\n\nAviso automático do Aprova.',
    exemplo: ['Carol', 'Carrossel de janeiro', 'Ellen Amadi', 'quinta (31/12)', 'https://aguiarco-aprova.vercel.app/dashboard/demandas'],
  },
  vence_hoje: {
    nome: 'aprova_vence_hoje_v1',
    texto: 'Oi, {{1}}! ⏳\n\nLembrete: *{{2}}*, do cliente {{3}}, vence hoje.\n\nAbra no Aprova: {{4}}\n\nSe tiver algum impedimento, avise a Kim ainda pela manhã.',
    exemplo: ['Brenda', 'Arte do calendário de janeiro', 'Neu Professional', 'https://aguiarco-aprova.vercel.app/dashboard/demandas'],
  },
  atrasada: {
    nome: 'aprova_atrasada_v1',
    texto: 'Oi, {{1}}.\n\nA demanda *{{2}}*, do cliente {{3}}, venceu em {{4}} e ainda não foi entregue.\n\nAbra no Aprova: {{5}}\n\nResponda esta mensagem dizendo até que horas você entrega.',
    exemplo: ['Brenda', 'Site da Suzane', 'Suzane Bressan', '23/12', 'https://aguiarco-aprova.vercel.app/dashboard/demandas'],
  },
  resumo_dia: {
    nome: 'aprova_resumo_do_dia_v1',
    texto: 'Bom dia, {{1}}! ☀️\n\nHoje você tem *{{2}}*.\n\nPrioridade do dia: {{3}}.\n\nLista completa no Aprova: {{4}}\n\nBom trabalho!',
    exemplo: ['Carol', '5 demandas, 1 delas atrasada', 'Carrossel 19/01 da Mega Hair', 'https://aguiarco-aprova.vercel.app/dashboard/demandas'],
  },
  resumo_semana: {
    nome: 'aprova_resumo_semana_v1',
    texto: 'Oi, {{1}}! 📊\n\nSeu resumo da semana: {{2}}.\n\nEm aberto para a próxima semana: {{3}}.\n\nObrigada pelo trabalho! Equipe Aguiar&Co',
    exemplo: ['Renata', '12 entregas, 11 no prazo', '3 demandas'],
  },
  reconhecimento: {
    nome: 'aprova_reconhecimento_v1',
    texto: 'Oi, {{1}}! 💚\n\nPassando para agradecer: {{2}}.\n\nIsso faz diferença para a Aguiar&Co. Obrigada!',
    exemplo: ['Carol', 'o carrossel da Mega Hair ficou lindo e a cliente aprovou de primeira'],
  },
  grupo_cliente: {
    nome: 'aprova_grupo_cliente_v1',
    texto: 'Oi, {{1}}! 💬\n\nO cliente *{{2}}* mandou mensagem no grupo às {{3}} e ainda está sem resposta.\n\nResponda ou marque no grupo a pessoa responsável.\n\nNenhuma mensagem de cliente fica sem resposta.',
    exemplo: ['Renata', 'Suzane Bressan', '9h40'],
  },
  material_cliente: {
    nome: 'aprova_material_cliente_v1',
    texto: 'Oi, {{1}}! 📁\n\nO cliente *{{2}}* enviou material novo:\n\n{{3}}.\n\nJá está na pasta do Drive: {{4}}\n\nAviso automático do Aprova.',
    exemplo: ['Brenda', 'Espaço Hi Beleza', '12 fotos do salão', 'https://drive.google.com/drive/folders/abc'],
  },
  reuniao: {
    nome: 'aprova_reuniao_v1',
    texto: 'Oi, {{1}}! 📅\n\nTemos reunião {{2}} às {{3}} sobre {{4}}.\n\n*Etiqueta de reunião Aguiar&Co:*\n✔️ Câmera sempre aberta\n✔️ Esteja apresentável: nada de moletom ou roupa de ficar em casa\n✔️ Entre 2 minutos antes, em lugar silencioso e com boa luz\n✔️ Microfone no mudo quando não estiver falando\n✔️ Tenha em mãos o que vai apresentar\n\nSomos uma empresa boutique.\n\nA primeira impressão é a que fica para o cliente.',
    exemplo: ['Duda', 'amanhã (29/12)', '10h', 'o planejamento de janeiro da Teresa Mello'],
  },
  pos_reuniao: {
    nome: 'aprova_demandas_pos_reuniao_v1',
    texto: 'Oi, {{1}}! 📝\n\nDepois da reunião com {{2}}, surgiram estas demandas: {{3}}.\n\nConfira se faltou alguma.\n\nSe faltou, responda esta mensagem com o que precisa entrar.',
    exemplo: ['Kimberly', 'Teresa Mello', 'Reels sobre TPM (Duda) · Arte do evento (Carol) · Relatório de janeiro (João)'],
  },
  captacao: {
    nome: 'aprova_captacao_conteudo_v1',
    texto: 'Oi, {{1}}! 🎥\n\nLembrete da captação de conteúdo do cliente *{{2}}*: {{3}}, às {{4}}, em {{5}}.\n\n*Antes de sair, confira:*\n✔️ Bateria carregada\n✔️ Memória livre\n✔️ Roteiro em mãos\n✔️ Estabilizador\n\nChegue 10 minutos antes.',
    exemplo: ['Renata', 'Espaço Hi Beleza', 'quarta (30/12)', '14h', 'Rua da Mooca, 1000'],
  },
  influencers: {
    nome: 'aprova_influencers_parcerias_v1',
    texto: 'Oi, {{1}}! 🤝\n\n*Lembrete do mês*\n\nPrecisamos de influencers e parcerias locais para *{{2}}*.\n\nAté {{3}}, traga {{4}}.\n\nRegistre tudo no Aprova para a Kim acompanhar.',
    exemplo: ['João', 'Espaço Hi Beleza', '10/01', 'ao menos 3 influencers e 2 ações com parceiros locais'],
  },
  aviso_geral: {
    nome: 'aprova_aviso_geral_v1',
    texto: 'Oi, {{1}}! 📣\n\nRecado da Aguiar&Co: {{2}}.\n\nQualquer dúvida, fale com a Kim.',
    exemplo: ['Carol', 'estaremos de recesso de 01 a 07/01 e voltamos na sexta, 08/01'],
  },
  confirmar_leitura: {
    nome: 'aprova_confirmar_leitura_v1',
    texto: 'Oi, {{1}}!\n\nPreciso que você confirme que viu isto: {{2}}.\n\nToque em *Ok, vi* para confirmar.',
    exemplo: ['Brenda', 'a partir de hoje, toda entrega de arte precisa ter o link da pasta das artes, e não o Doc do calendário'],
    botoes: ['Ok, vi'],
  },
} satisfies Record<string, Modelo>;

export type ModeloKey = keyof typeof MODELOS;
