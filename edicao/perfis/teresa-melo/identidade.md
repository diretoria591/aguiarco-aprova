# Identidade — Teresa Mello (reels)

Origem: prints do reel de referência (ref01, ref02), analisados em 2026-11-25. Tendência, não regra.
Medidas em vídeo 1080x1920.

## Legenda bilíngue
- Duas linhas, cada uma numa caixa própria com cantos bem arredondados (raio ~ metade da altura da caixa) e sombra suave embaixo (ref02).
- **Português (em cima, a fala):** texto branco, negrito grosso, sobre caixa verde `#1E7821` (medido na ref02; a ref01 mede `#007600`). Altura da letra ~70 px. (ref01, ref02)
- **Inglês (embaixo, a tradução):** texto no mesmo verde `#1E7821`, negrito grosso, sobre caixa branco-acinzentada `#E7E3E4`. Um pouco menor que o português (~60 px). (ref02)
- A caixa abraça o texto (largura variável), centralizada.
- Poucas palavras por vez: 3 a 5 por trecho, trocando junto com a fala. Tudo em minúsculas na ref01 e com maiúscula inicial na ref02; usar maiúscula só no começo da frase.
- **Nunca deixar a linha passar da largura da tela.** Na ref02 "Você sabia que o seu corpo" vaza para fora: limite de ~900 px de largura; se não couber, menos palavras por trecho.
- Fonte: sem serifa, arredondada e pesada. Usar Nunito Black ou Montserrat ExtraBold (gratuitas) até a pessoa informar a original.
- Posição: na referência fica bem baixa (~77% e ~83% da altura), em cima do nome e da descrição do Instagram. Usar na altura do peito, **nunca no pescoço** (pedido da Teresa em 25/11): centro do português em y≈1460 (y≈1530 com foto em cima), inglês logo abaixo, com 16 px de espaço entre as caixas. Abaixo de ~1720 o nome e a descrição do Instagram cobrem.

## Tradução da legenda (pedido em 14/12)
- Fala em português → inglês britânico nativo (UK). Fala em inglês → português do Brasil falado. Nada de tradução literal.

## Fotos
- A foto ocupa a faixa de cima, largura inteira, ~37% da altura (0 a ~710 px), cortada para preencher, sem borda. Ela continua embaixo, enquadrada para o rosto ficar na faixa de baixo. (ref02)
- Corte seco na entrada e na saída da foto (na ref02 não há borda nem moldura).
- Fotos realistas, luz natural, tons quentes e neutros (ref02).

## Cores da marca
- Verde `#1E7821` (principal), branco `#FFFFFF`, cinza-claro `#E7E3E4`.

## Persona das fotos (pedido em 25/11)
- Uma persona só por vídeo, a mesma do começo ao fim. A cliente gosta de mulher de **cabelo preto**: padrão "Brazilian woman in her late 40s, straight shoulder-length black hair, light olive skin, brown eyes, warm natural look".
- Gerar a primeira foto dela e usar como referência (`imageReferences`) em todas as outras. **Persona fixa entre vídeos:** media id do Canva `MAHb8oeB6BI` (mulher de cabelo preto no sofá), usada nos vídeos 4 e 5.
- Muitas fotos, uma emendando na outra, ocupando a faixa de cima quase o vídeo todo.

## Gancho (título fixo no começo, pedido em 14/12; ref03)
- Nos primeiros ~5 s, um título de 3 linhas empilhadas no centro, acima do rosto, **na paleta verde da legenda** (pedido em 14/12): linha 1 texto verde `#1E7821` em caixa cinza-clara `#E7E3E4`; linha 2 (a mais forte, em MAIÚSCULAS, maior) texto branco em caixa verde `#1E7821`; linha 3 texto verde em caixa cinza-clara. Caixas retas, sem arredondar.
- O texto é escrito para o tema do vídeo, curioso e direto (ex.: "Creatina não é / SÓ PRA ACADEMIA / e a glutamina também não"). Nunca copiar o texto da referência. **Na língua em que ela fala:** português se ela fala português; inglês britânico se ela fala inglês (pedido em 14/12).
- Sem foto em cima nem destaque durante o gancho; entra com um pop.
- **Nunca em cima do rosto** (pedido em 14/12): o bloco fica acima do topo da cabeça. O `compor.py` calcula pela altura do rosto (`rosto_y`): termina ~330 px acima do centro do rosto e não sobe além de y=230 (faixa do topo do Instagram).
