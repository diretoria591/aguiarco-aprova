#!/usr/bin/env python3
"""Testa cortes candidatos (tempo do original): transcreve o trecho com e sem o corte e aceita só se o texto não mudar.

Uso: FALA_LINGUA=pt python3 testar_cortes.py WORKDIR CANDIDATOS.json [--model caminho]
CANDIDATOS.json: [[a, b], ...]. Imprime e grava WORKDIR/cortes_aceitos.json.
Lê WORKDIR/audio.wav (áudio do original, gerado pelo analyze.py).
"""
import json, os, re, sys, wave
import numpy as np
from faster_whisper import WhisperModel
wd, cf = sys.argv[1], sys.argv[2]
model = sys.argv[sys.argv.index("--model") + 1] if "--model" in sys.argv else "/root/whisper-large-v3"
lang = os.environ.get("FALA_LINGUA", "pt")
w = wave.open(os.path.join(wd, "audio.wav")); sr = w.getframerate()
x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
if w.getnchannels() == 2: x = x.reshape(-1, 2).mean(1)
if sr != 16000:
    import subprocess
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(wd, "audio.wav"), "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], capture_output=True).stdout
    x = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768; sr = 16000
m = WhisperModel(model, device="cpu", compute_type="int8")
norm = lambda s: re.sub(r"[^\w ]", "", s.lower()).split()
def tr(pedacos):
    a = np.concatenate([x[int(p * sr):int(q * sr)] for p, q in pedacos])
    segs, _ = m.transcribe(a, language=lang, beam_size=5, condition_on_previous_text=False)
    return " ".join(s.text for s in segs).strip()
ok = []
for a, b in json.load(open(cf)):
    s, e = max(0, a - 1.5), b + 1.5
    t1, t2 = tr([(s, e)]), tr([(s, a), (b, e)])
    aceito = norm(t1) == norm(t2)
    print(f"{a:7.2f}-{b:7.2f} {'OK ' if aceito else 'NÃO'} | {t1} | {t2}")
    if aceito: ok.append([a, b])
json.dump(ok, open(os.path.join(wd, "cortes_aceitos.json"), "w"))
print(len(ok), "aceitos")
