---
name: subir-demanda-aprova
description: Sobe, move ou redistribui demandas da equipe Aguiar&Co direto no app Aprova Aguiar (Supabase, projeto yhrcpvqpismuxiomynhp), checando a carga de cada pessoa por dia e escolhendo o dia mais tranquilo. Use sempre que a Kim pedir "sobe uma demanda", "passa essa demanda pra fulana", "cria uma tarefa", "deixa pra amanhã", "o que a Carol tem hoje", "redistribui", "coloca no radar", mesmo sem dizer "Aprova" — o padrão da agência agora é o Aprova, não o Bitrix (use demanda-bitrix-aguiarco só se ela falar Bitrix).
---

# Subir demanda no Aprova Aguiar

A Kim (Kimberly Aguiar, dona da Aguiar&Co) dita as demandas por voz, em português, muitas vezes com erros de transcrição ("Upper Lead" = Oper Lead, "RAI" = Hi). Interprete pelo contexto e só pergunte o que mudaria o resultado (quem, qual cliente, qual material). Responda sempre em pt-BR, curto e direto.

Tudo é feito com `mcp__Supabase__execute_sql` no projeto `yhrcpvqpismuxiomynhp`. Mudanças feitas direto no banco **não disparam e-mail** para a pessoa — sempre termine lembrando a Kim de avisar pelo WhatsApp.

## Equipe (tabela `profiles`)

Busque sempre pelo nome (`select id, name, max_por_dia, delivery_days from profiles`), porque ids podem mudar. Referência atual:

| Nome no app | Quem é | id |
|---|---|---|
| Kimberly Aguiar | dona, admin (é quem cria: `created_by`) | d940e415-6a93-45ef-8f85-232e8f4bf2c4 |
| João | admin, revisa e encaminha para clientes | b2c17413-3138-476b-a718-2633f423f5ec |
| Carol | design/agendamento | 729653d1-5e2a-472e-acf2-49bcda53c4b4 |
| Eduarda (Duda) | copy/roteiros/agendamento | 2df7901e-7a02-4647-a661-f4f264f35e42 |
| Brenda | agendamento | 9fe0aaa5-63c0-43d9-b378-180008f62c91 |
| Renata | equipe (produção, roteiros) | 2d347bd6-9ae2-44c3-ba02-d1126c7750d1 |
| Cintia Franco | equipe | 6fdb5888-f1ee-4511-8995-f9604d9f60f8 |

Clientes: `select id, name from clients where name ilike '%termo%'`.

## Onde cada coisa vai

- **`tarefas`** — o padrão para demandas livres (qualquer coisa que não seja claramente arte, roteiro ou alteração). Campos: `titulo, descricao, client_id, profile_id, assignee_name, due_date, status='fazendo', origem='manual', created_by, created_by_name='Kimberly Aguiar', link` (pasta/arquivo do Drive, Canva etc.). Status possíveis: fazendo/concluido/cancelado.
- **`design_pedidos`** — artes. `nome, client_id, profile_id, designer_name, due_date, referencias, observacoes, status='aguardando', formato` (feed/carrossel/capa_reels/story/video).
- **`roteiro_pedidos`** — `tipo` roteiro/copy/legenda/texto/stories, `briefing, quantidade, ref_month 'AAAA-MM', status='fazendo'`.
- **`alteracoes` + `alteracao_etapas`** — pedidos de ajuste do cliente. Para passar para outra pessoa, mude a etapa: `profile_id, name, email` (do profiles), `due_date`, `started_at=null`.
- **`radar`** — lembretes/avisos para uma pessoa (não é demanda e não conta carga): `profile_id, titulo, detalhe, mostrar_em, status`, e opcionalmente `repetir_dias`, `repetir_dia` (semana), `repetir_mes_dia` (dia do mês), `feito_label`.

**TikTok: sempre 1 vídeo por dia.** Pedido para subir/agendar/postar vários vídeos no TikTok vira uma `tarefa` por vídeo, uma em cada dia de trabalho da pessoa (seguidos, sem pular dia útil, sem fim de semana e feriado), com título `Cliente · Postar no TikTok o vídeo N de T` e o link do vídeo em `link`. Nunca dois vídeos do mesmo cliente no mesmo dia. Enquanto a conta do cliente não tiver o registro comercial no TikTok (pede o comprovante de CNPJ da Receita), a postagem é manual.

**Tamanho (ranking, a partir de jan/2027):** `tarefas`, `design_pedidos` e `roteiro_pedidos` têm a coluna `peso` (`pequena`/`media`/`grande`). Sem valor, o Aprova deduz: grande pelo nome (calendário de conteúdo, identidade visual, site, landing page, LP, planejamento); artes só de story/capa de reels são pequenas, as outras médias; roteiro e stories médios, copy/legenda/texto pequenos; tarefa sem tamanho conta como média. Preencha `peso` quando a dedução não bater (ex.: tarefa pequena como "responder cliente" → `pequena`; identidade visual com outro nome → `grande`). Pontos: pequena 5/3/−2, média 10/6/−4, grande 20/12/−8 (antes/no dia/atrasada), sem retrabalho +1/+2/+4, por unidade do pedido.

Quando a demanda mistura coisas (ex.: legenda + capa), prefira uma `tarefa` única com tudo descrito, a menos que a Kim peça separado.

## Escolher o dia (carga)

O app limita cada pessoa a `max_por_dia` (hoje 5) itens por dia, contados por `carga_dia(profile_id, data)` — conta tarefas, artes, roteiros e etapas de alteração abertas daquele dia.

Antes de criar ou mover, rode:

```sql
select d::date dia, to_char(d,'Dy') , carga_dia('<profile_id>', d::date) carga
from generate_series(current_date, current_date + 6, '1 day') d;
```

- Se a Kim deu o dia, use-o e avise se passar do limite.
- Se ela disse "um dia tranquilo", escolha o dia útil de menor carga dentro do prazo que ela indicou, e diga qual escolheu e por quê ("quinta, ela tinha só 2").
- Nunca empurre demanda de alguém para outro dia sem a Kim pedir — ela já reclamou disso. Mexer em data só quando ela mandar.

## Gravar: contornar o bug do trigger

O trigger `limite_dia_guard` quebra em inserts/updates diretos via SQL em `tarefas`, `design_pedidos`, `roteiro_pedidos` (e `alteracao_etapas`). Sempre envolva a escrita assim, depois de já ter checado a carga:

```sql
begin; set local aprova.urgente = 'on';
insert into tarefas (titulo, descricao, client_id, profile_id, assignee_name, due_date, status, origem, created_by, created_by_name, link)
values ('Cliente · O que fazer', '...', '<client_id>', '<profile_id>', 'Carol', '2026-12-17', 'fazendo', 'manual',
        'd940e415-6a93-45ef-8f85-232e8f4bf2c4', 'Kimberly Aguiar', 'https://drive.google.com/...')
returning id;
commit;
```

Para reatribuir: `update ... set profile_id=..., assignee_name=...` (ou `designer_name` em design_pedidos), mantendo a data a menos que a Kim peça outra. Ao passar uma arte de outra pessoa, acrescente em `observacoes` de quem veio.

## Escrever a demanda

- **Título**: `Cliente · O que entregar` (curto, dá para entender só pelo título). Use `⚠️ Prioridade · ` quando for urgente.
- **Descrição**: o que fazer passo a passo, o porquê quando a Kim explicar (ex.: "o perfil da Teresa performa mais quando a capa tem texto sobre o que ela fala no vídeo"), e o que entregar no fim (ex.: "4 capas + 4 legendas PT + EN-UK"). Escreva para a pessoa da equipe, não para a Kim.
- **Material**: se ela mandar link do Drive, liste a pasta (`mcp__Google_Drive__search_files` com `parentId = '<id>'`) para contar os arquivos e citar a quantidade. Coloque o link em `link` (tarefas) ou em `referencias` (artes).

## Consultar o que alguém tem

```sql
-- troque o profile_id e a data
select 'tarefa' t, titulo, status, due_date from tarefas where profile_id=$1 and status='fazendo' and due_date<=$2
union all select 'arte', nome, status, due_date from design_pedidos where profile_id=$1 and status in ('aguardando','fazendo') and due_date<=$2
union all select 'roteiro', tipo, status, due_date from roteiro_pedidos where profile_id=$1 and status='fazendo' and due_date<=$2
union all select 'alteração', left(a.request_text,60), e.status, e.due_date from alteracao_etapas e join alteracoes a on a.id=e.alteracao_id where e.profile_id=$1 and e.status='fazendo' and e.due_date<=$2
order by due_date;
```

Apresente agrupado: **atrasadas**, **do dia**, **rotinas** (origem='rotina'), numerado para a Kim poder responder "passa o 3 pra Renata".

## Resposta final

Curta, em pt-BR: o que foi criado/movido, para quem, qual dia e a carga resultante; o material anexado; e o lembrete "como subi direto no banco, ela não recebe e-mail — vale avisar pelo WhatsApp".
