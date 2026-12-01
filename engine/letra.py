"""Letra palavra por palavra.

1. Tempo aproximado de cada linha: do LRC (lrclib/manual) ou, sem LRC, do Whisper.
2. Corrige atraso geral (vídeo com introdução diferente) comparando onde há voz.
3. Alinha cada linha na voz separada com o MMS (torchaudio, "forced alignment"):
   sai o tempo de cada palavra.
4. Confere: se o alinhamento ficar ruim na maioria das linhas, roda o Whisper e
   compara o texto cantado com a letra (letra errada / outra versão).
"""
import difflib
import json
import os
import re

import numpy as np
from unidecode import unidecode

from comum import rodar

SR = 16000
TS = re.compile(r'\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]')
WORD_TS = re.compile(r'<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>')
SECAO = re.compile(r'^\s*[\[(].{0,30}[\])]\s*$')  # [Refrão], (2x)...
ALUCINACOES = re.compile(
    r'(legenda|amara\.org|obrigad[oa] por assistir|inscreva|subtitles|thanks for watching|transcri[cç])',
    re.I,
)

LIMIAR_LINHA = 0.12   # confiança média mínima das palavras de uma linha


def r2(x):
    return round(float(x), 2)


def eh_lrc(texto):
    return len(TS.findall(texto or '')) >= 3


def parse_lrc(texto):
    marcas = []
    for bruto in (texto or '').splitlines():
        tags = TS.findall(bruto)
        if not tags:
            continue
        txt = WORD_TS.sub('', TS.sub('', bruto)).strip()
        for mm, ss in tags:
            marcas.append((int(mm) * 60 + float(ss.replace(':', '.')), txt))
    marcas.sort(key=lambda x: x[0])
    linhas = []
    for i, (t, txt) in enumerate(marcas):
        if not txt:
            continue
        prox = marcas[i + 1][0] if i + 1 < len(marcas) else t + 6
        linhas.append({'t': t, 'e': min(max(prox, t + 0.5), t + 8), 'text': txt})
    return linhas


def gerar_lrc(linhas):
    out = []
    for l in linhas:
        t = max(0.0, l['t'])
        out.append(f"[{int(t // 60):02d}:{t % 60:05.2f}] {l['text']}")
    return '\n'.join(out) + '\n'


def norm(w):
    s = unidecode(w).lower()
    s = re.sub(r"[^a-z']", '', s)
    return s.strip("'")


def similaridade(a, b):
    A = [x for x in (norm(w) for w in a.split()) if x]
    B = [x for x in (norm(w) for w in b.split()) if x]
    if not A or not B:
        return 0.0
    return round(difflib.SequenceMatcher(None, A, B, autojunk=False).ratio(), 3)


# ------------------------------------------------------------------
# Onde há voz (para achar o atraso geral e limpar o Whisper)
# ------------------------------------------------------------------

def atividade(y, fps=50, limiar=-28):
    hop = SR // fps
    n = len(y) // hop
    if n == 0:
        return np.zeros(0, np.float32)
    fr = y[: n * hop].reshape(n, hop)
    rms = np.sqrt((fr ** 2).mean(axis=1) + 1e-12)
    ref = np.percentile(rms, 95)
    return (20 * np.log10(rms / (ref + 1e-12)) > limiar).astype(np.float32)


def ajustar_inicios(linhas, y, fps=100, recuo=0.35):
    """O alinhador marca o começo da palavra um pouco tarde (pico do CTC).
    Quando antes da palavra há silêncio, puxa o início para onde a voz realmente começa."""
    act = atividade(y, fps, limiar=-35)
    ant = None          # palavra anterior (mesmo que em outra linha)
    fim_linha_ant = 0.0
    for l in linhas:
        ws = l.get('words')
        if not ws:
            ant = None
            fim_linha_ant = l['e']
            continue
        for i, w in enumerate(ws):
            if ant is not None and w['t'] - ant['e'] < 0.12:
                ant = w
                continue   # colada na anterior: o tempo relativo do alinhador já é bom
            lim = max(w['t'] - recuo, fim_linha_ant if i == 0 and ant is None else 0.0)
            if ant is not None:
                lim = max(lim, ant['e'] - 0.02, ant['t'] + 0.08)
            k = int(w['t'] * fps)
            j = k
            while j - 1 >= 0 and (j - 1) / fps >= lim and j - 1 < len(act) and act[j - 1]:
                j -= 1
            if j < k:
                novo = r2(j / fps)
                if ant is not None and ant['e'] > novo:
                    ant['e'] = max(novo, ant['t'] + 0.04)
                w['t'] = novo
            ant = w
        l['t'] = ws[0]['t']
        fim_linha_ant = l['e']
    # uma linha não pode invadir a seguinte
    for i in range(len(linhas) - 1):
        a, b = linhas[i], linhas[i + 1]
        if a['e'] > b['t']:
            a['e'] = max(b['t'], a['t'] + 0.1)
            for w in a.get('words', []):
                w['e'] = min(w['e'], a['e'])
                w['t'] = min(w['t'], w['e'])


def estimar_atraso(y, linhas, fps=50, maximo=25.0):
    """Quanto a letra inteira precisa andar (s) para casar com a voz. 0 se não tiver certeza."""
    act = atividade(y, fps)
    if not len(act) or len(linhas) < 4:
        return 0.0
    masc = np.zeros_like(act)
    for l in linhas:
        a = int(l['t'] * fps)
        b = int(min(l['e'], l['t'] + 1.0 + 0.09 * len(l['text'])) * fps)
        a, b = max(0, a), max(0, min(len(masc), b))
        masc[a:b] = 1
    A = act - act.mean()
    M = masc - masc.mean()
    full = np.correlate(A, M, mode='full')   # full[centro + lag] = soma A[n + lag] * M[n]
    centro = len(M) - 1
    L = int(maximo * fps)
    lags = np.arange(-L, L + 1)
    lags = lags[(centro + lags >= 0) & (centro + lags < len(full))]
    vals = full[centro + lags]
    c0 = full[centro]
    k = int(np.argmax(vals))
    melhor = lags[k] / fps
    if abs(melhor) < 0.2 or vals[k] <= 0:
        return 0.0
    ganho = vals[k] / c0 if c0 > 0 else np.inf
    exige = 1.05 if abs(melhor) <= 4 else 1.2
    return float(melhor) if ganho >= exige else 0.0


# ------------------------------------------------------------------
# Alinhamento forçado (MMS, torchaudio)
# ------------------------------------------------------------------

_MMS = {}


def _mms(threads):
    if not _MMS:
        import warnings
        warnings.filterwarnings('ignore', category=UserWarning, module=r'torchaudio.*')
        import torch
        import torchaudio
        torch.set_num_threads(max(1, int(threads)))
        b = torchaudio.pipelines.MMS_FA
        modelo = b.get_model()
        modelo.eval()
        _MMS.update(torch=torch, modelo=modelo, tok=b.get_tokenizer(), ali=b.get_aligner())
    return _MMS


def _alinhar_janela(y, t0, t1, palavras, threads):
    """[início, fim, confiança] de cada palavra (None nas que não têm letras, ex.: números)."""
    mm = _mms(threads)
    a = max(0, int(t0 * SR))
    b = min(len(y), int(t1 * SR))
    seg = y[a:b]
    normais = [norm(w) for w in palavras]
    idx = [i for i, n in enumerate(normais) if n]
    if not idx or len(seg) < int(0.3 * SR):
        return None
    x = seg.astype(np.float32)
    x = (x - x.mean()) / (x.std() + 1e-7)
    torch = mm['torch']
    with torch.inference_mode():
        em, _ = mm['modelo'](torch.from_numpy(x).unsqueeze(0))
    em = em[0]
    tokens = mm['tok'](['*'] + [normais[i] for i in idx] + ['*'])
    if em.shape[0] < sum(len(t) for t in tokens) + 4:
        return None
    try:
        spans = mm['ali'](em, tokens)
    except Exception:
        return None
    passo = (len(seg) / SR) / em.shape[0]
    base = a / SR
    res = [None] * len(palavras)
    for k, i in enumerate(idx):
        sp = spans[k + 1]
        res[i] = [base + sp[0].start * passo, base + sp[-1].end * passo, float(np.mean([s.score for s in sp]))]
    return res


def _montar_palavras(palavras, r):
    n = len(palavras)
    ts = [x[:2] if x else None for x in r]
    for i in range(n):  # palavras sem letras ficam entre as vizinhas
        if ts[i] is None:
            ant = next((ts[j][1] for j in range(i - 1, -1, -1) if ts[j]), None)
            prox = next((ts[j][0] for j in range(i + 1, n) if ts[j]), None)
            a = ant if ant is not None else prox
            b = prox if prox is not None else ant
            ts[i] = [a, max(a, b)]
    words = []
    for i, w in enumerate(palavras):
        s, e = ts[i]
        if words and s < words[-1]['t']:
            s = words[-1]['t']
        words.append({'t': s, 'e': max(e, s + 0.06), 'w': w})
    for i in range(len(words) - 1):
        prox = words[i + 1]['t']
        if 0 < prox - words[i]['e'] < 0.3:   # preenchimento contínuo entre palavras coladas
            words[i]['e'] = prox
        if words[i]['e'] > prox:
            words[i]['e'] = max(prox, words[i]['t'] + 0.02)
    for w in words:
        w['t'], w['e'] = r2(w['t']), r2(w['e'])
    return words


def _alinhar_linhas(y, linhas, threads, progresso=None):
    dur = len(y) / SR
    out = []
    for i, l in enumerate(linhas):
        if progresso:
            progresso(i / max(1, len(linhas)))
        palavras = l['text'].split()
        linha = {'t': l['t'], 'e': l['e'], 'text': l['text'], 'conf': 0.0}
        r = None
        if palavras and l['t'] < dur:
            r = _alinhar_janela(y, max(0.0, l['t'] - 1.0), min(dur, l['e'] + 0.8), palavras, threads)
        if r:
            notas = [x[2] for x in r if x]
            linha['conf'] = float(np.mean(notas)) if notas else 0.0
            if linha['conf'] >= LIMIAR_LINHA:
                words = _montar_palavras(palavras, r)
                linha['words'] = words
                linha['t'] = words[0]['t']
                linha['e'] = max(words[-1]['e'], words[0]['t'] + 0.3)
        out.append(linha)
    # uma linha não pode invadir a seguinte
    for i in range(len(out) - 1):
        a, b = out[i], out[i + 1]
        if a['e'] > b['t']:
            a['e'] = max(b['t'], a['t'] + 0.1)
            for w in a.get('words', []):
                w['e'] = min(w['e'], a['e'])
                w['t'] = min(w['t'], w['e'])
    return out


def _deslocar(linhas, d):
    return [{**l, 't': l['t'] + d, 'e': l['e'] + d} for l in linhas]


# ------------------------------------------------------------------
# Whisper (whisper.cpp)
# ------------------------------------------------------------------

def _exe_whisper(pasta):
    return os.path.join(pasta, 'whisper-cli.exe' if os.name == 'nt' else 'whisper-cli')


def whisper_na_gpu(whisper_dir):
    """Versão compilada com Vulkan (placa de vídeo) em <whisper>/vulkan."""
    return os.path.isfile(_exe_whisper(os.path.join(whisper_dir, 'vulkan')))


def whisper_segmentos(y, whisper_dir, threads, log, tmpdir):
    exe = _exe_whisper(whisper_dir)
    modelo = os.path.join(whisper_dir, 'ggml-large-v3-turbo-q5_0.bin')
    if not (os.path.isfile(exe) and os.path.isfile(modelo)):
        log('Whisper não instalado: pulando conferência')
        return None
    import soundfile as sf
    wav = os.path.join(tmpdir, 'voz16k.wav')
    sf.write(wav, y, SR, subtype='PCM_16')
    base = os.path.join(tmpdir, 'whisper')
    args = ['-m', modelo, '-f', wav, '-l', 'auto', '-oj', '-of', base, '-t', str(threads),
            '-np', '-ml', '60', '-sow', '-sns']
    onde = 'CPU'
    if whisper_na_gpu(whisper_dir):
        try:
            rodar([_exe_whisper(os.path.join(whisper_dir, 'vulkan')), *args], timeout=1800)
            onde = 'GPU'
        except Exception as e:
            log(f'Whisper na GPU falhou, usando a CPU: {str(e)[:200]}')
    if onde == 'CPU':
        rodar([exe, *args], timeout=1800)
    with open(base + '.json', encoding='utf-8', errors='replace') as f:
        d = json.load(f)
    act = atividade(y, 50)
    segs = []
    for s in d.get('transcription', []):
        a = s['offsets']['from'] / 1000
        b = s['offsets']['to'] / 1000
        txt = (s.get('text') or '').strip()
        if not txt or ALUCINACOES.search(txt) or not re.search(r'\w', txt):
            continue
        ia, ib = int(a * 50), max(int(a * 50) + 1, int(b * 50))
        trecho = act[ia:ib]
        if trecho.size and trecho.mean() < 0.15:   # quase sem voz: provável alucinação
            continue
        if segs and norm(segs[-1][2]) == norm(txt) and a - segs[-1][1] < 0.5 and len(segs) > 2 and norm(segs[-2][2]) == norm(txt):
            continue   # mesma frase repetida 3x colada: alucinação clássica
        segs.append((a, b, txt))
    # pedacinhos soltos ("aí?") voltam para a linha anterior
    juntos = []
    for a, b, txt in segs:
        if juntos and len(txt.split()) <= 2 and a - juntos[-1][1] < 0.4 and len(juntos[-1][2]) + len(txt) <= 80:
            pa, _, ptxt = juntos[-1]
            juntos[-1] = (pa, b, ptxt + ' ' + txt)
        else:
            juntos.append((a, b, txt))
    segs = juntos
    for p in (wav, base + '.json'):
        try:
            os.remove(p)
        except OSError:
            pass
    log(f"Whisper ({onde}): {len(segs)} trechos (idioma {d.get('result', {}).get('language', '?')})")
    return segs


def _linhas_de_texto_plano(plano, segs, dur):
    """Letra sem tempo + transcrição do Whisper -> tempo aproximado de cada linha."""
    lw = [(li, n) for li, txt in enumerate(plano) for n in (norm(w) for w in txt.split()) if n]
    ww = []
    for s, e, txt in segs:
        ws = [x for x in (norm(w) for w in txt.split()) if x]
        for k, w in enumerate(ws):
            ww.append((s + (e - s) * k / max(1, len(ws)), w))
    if not lw or not ww:
        return []
    sm = difflib.SequenceMatcher(None, [w for _, w in lw], [w for _, w in ww], autojunk=False)
    t = [None] * len(plano)
    for blk in sm.get_matching_blocks():
        for k in range(blk.size):
            li = lw[blk.a + k][0]
            tt = ww[blk.b + k][0]
            if t[li] is None or tt < t[li]:
                t[li] = tt
    conhecidas = [i for i, x in enumerate(t) if x is not None]
    if not conhecidas:
        return []
    for i in range(len(t)):
        if t[i] is not None:
            continue
        ant = max((j for j in conhecidas if j < i), default=None)
        prox = min((j for j in conhecidas if j > i), default=None)
        if ant is not None and prox is not None:
            t[i] = t[ant] + (t[prox] - t[ant]) * (i - ant) / (prox - ant)
        elif ant is not None:
            t[i] = t[ant] + 3.0 * (i - ant)
        else:
            t[i] = max(0.0, t[prox] - 3.0 * (prox - i))
    for i in range(1, len(t)):
        t[i] = max(t[i], t[i - 1] + 0.5)
    linhas = []
    for i, txt in enumerate(plano):
        prox = t[i + 1] if i + 1 < len(t) else t[i] + 6
        if t[i] >= dur:
            break
        linhas.append({'t': t[i], 'e': min(prox, t[i] + 8), 'text': txt})
    return linhas


# ------------------------------------------------------------------
# Principal
# ------------------------------------------------------------------

def alinhar_letra(y, texto, log, threads=4, whisper=None, progresso=None, fonte='lrclib'):
    """y: voz separada (16 kHz). texto: LRC ou texto plano (pode ser vazio).
    whisper: função sem argumentos que devolve [(início, fim, texto)] ou None.
    Retorna o conteúdo do letra.json, ou None se não houver letra."""
    dur = len(y) / SR
    texto = texto or ''
    status = None
    sim = None
    if eh_lrc(texto):
        linhas = parse_lrc(texto)
    else:
        segs = whisper() if whisper else None
        if not segs:
            return None
        plano = [l.strip() for l in texto.splitlines() if l.strip() and not SECAO.match(l)]
        if plano:
            linhas = _linhas_de_texto_plano(plano, segs, dur)
            sim = similaridade(' '.join(plano), ' '.join(s[2] for s in segs))
            status = 'ok' if sim >= 0.4 else 'suspeita'
        else:
            linhas = [{'t': s, 'e': e, 'text': t} for s, e, t in segs]
            fonte = 'whisper'
            status = 'transcrita'
    if not linhas:
        return None

    atraso = estimar_atraso(y, linhas) if fonte != 'whisper' else 0.0
    if atraso:
        log(f'Letra: atraso geral de {atraso:+.2f}s corrigido')
        linhas = _deslocar(linhas, atraso)

    res = _alinhar_linhas(y, linhas, threads, progresso)
    # segunda passada se as linhas alinhadas mostram que ainda sobrou atraso
    difs = [r['t'] - l['t'] for r, l in zip(res, linhas) if r.get('words')]
    if len(difs) >= 4 and abs(float(np.median(difs))) > 0.35:
        resto = float(np.median(difs))
        log(f'Letra: ajuste fino de {resto:+.2f}s, alinhando de novo')
        linhas = _deslocar(linhas, resto)
        atraso += resto
        res = _alinhar_linhas(y, linhas, threads, progresso)

    ajustar_inicios(res, y)
    boas = sum(1 for r in res if r.get('words'))
    confianca = boas / max(1, len(res))
    medias = [r['conf'] for r in res if r['conf'] > 0]
    log(f'Letra: {boas}/{len(res)} linhas palavra por palavra '
        f'(confiança mediana {np.median(medias) if medias else 0:.2f})')

    if status is None:
        if confianca >= 0.6:
            status = 'ok'
        else:
            segs = whisper() if whisper else None
            if segs:
                sim = similaridade(' '.join(l['text'] for l in linhas), ' '.join(s[2] for s in segs))
                status = 'ok' if sim >= 0.4 else 'suspeita'
                log(f'Letra x Whisper: similaridade {sim:.2f}')
            else:
                status = 'suspeita'

    saida = []
    for r in res:
        linha = {'t': r2(r['t']), 'e': r2(r['e']), 'text': r['text']}
        if r.get('words'):
            linha['words'] = r['words']
        saida.append(linha)
    return {
        'versao': 1,
        'fonte': fonte,
        'atraso': r2(atraso),
        'linhas': saida,
        'verificacao': {'status': status, 'similaridade': sim, 'confianca': r2(confianca)},
    }
