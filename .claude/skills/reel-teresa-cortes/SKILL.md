---
name: reel-teresa-cortes
description: "Corta o reel da Teresa: tira pausas, respirações, tentativas e repetições mantendo sempre a última versão da frase, e aplica o zoom seco de 5% em 3 a 4 ênfases. Use em /reel-teresa-cortes, após a reel-teresa-preparar."
---

# reel-teresa-cortes

Entrega o vídeo cortado (`corte_vNN.mp4`), ainda sem legenda, fotos ou sons. As regras de corte são as mesmas da skill `edicao-reels-falados`: **leia a seção "Regras editoriais da cliente" e os passos 2 a 6 de lá** e siga, com as diferenças abaixo.

- **Lê:** `<pasta>/work/regions.txt` e `full.txt`, `rosto_y` do estado.
- **Escreve:** `<pasta>/edit.json`, `<pasta>/corte_vNN.mp4`, `<pasta>/work/segments.json`, `<pasta>/work/edit_audio.wav`.
- **Próximo passo:** `reel-teresa-legenda`.

## Diferenças em relação à edicao-reels-falados
- Scripts em `edicao/scripts/` (`analyze.py`, `probe.py`, `render.py`, `verify.py`, cópias dos da skill original).
- `anchor` do zoom: `[0.5, rosto_y]`.
- **Zoom e destaque não coincidem:** escolha as ênfases do zoom pensando que as palavras-chave em destaque (etapa visuais) também caem em frases de impacto. Zoom em 3–4 momentos; os destaques podem cair nos mesmos momentos, porque um reforça o outro.
- Saída: `python3 -I edicao/scripts/render.py <pasta>/video.mp4 <pasta>/work <pasta>/edit.json <pasta>/corte_v01.mp4`.

## Travadas (pedido em 25/11: "ela fica travando... tem que cortar pra deixar mais fluido")
O Whisper não escreve muletas e travadas ("é...", "ã", "me... metabolismo", sílaba arrastada), então elas passam despercebidas na transcrição. Depois do primeiro render:
1. `python3 -I edicao/scripts/muletas.py <pasta>/work` lista trechos com voz e sem palavra, e palavras curtas alongadas, já com o tempo no original.
2. Olhe também, em `work/palavras.json`, palavras seguidas de um buraco grande antes da próxima (ex.: "seu" e "metabolismo" 1,4 s depois): costuma ser uma travada dentro do trecho. Veja o envelope (`probe.py --db`) para achar os pedaços de voz no meio.
3. Teste todos de uma vez com `FALA_LINGUA=<en|pt> python3 -I edicao/scripts/testar_cortes.py <pasta>/work candidatos.json` (lista `[[a, b], ...]` no tempo do original): transcreve com e sem cada corte e aceita só se o texto continuar idêntico (grava `work/cortes_aceitos.json`). Diferença só de grafia ("3 a.m."/"3am", "Teresa"/"Theresa") também pode ser aceita; se mudar uma palavra, não corta.
4. Junte todos no `edit.json` e renderize de novo. Se legenda, fotos e sons já existirem, remapeie os tempos pela palavra (mesmo índice de palavra no `palavras.json` antigo e no novo).

## Conferir (obrigatório, porque a pessoa só vê o final)
`verify.py` e leitura da transcrição final inteira: nenhuma frase repetida, nenhuma palavra comida, nenhuma frase sem sentido. A primeira versão quase sempre tem 2 ou 3 ajustes: corrija e renderize de novo antes de seguir.
Anote no estado as aparas duvidosas (ex.: "Bom..." solto, um CTA que parecia regravação) com `--set duvidas_cortes "[...]"`, para contar no resumo final.

`estado.py <pasta> --set corte "corte_v01.mp4" --etapa cortes=concluido`.

## Regras comuns
Leia `.claude/skills/reel-teresa-melo/regras-comuns.md` (uma vez por sessão).
