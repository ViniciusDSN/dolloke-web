"""Gabarito de notas a partir da voz separada.

Formato v2: {"versao": 2, "notas": [{"s": início, "e": fim, "m": nota MIDI}]}
Antes era um ponto a cada 0,1 s ({t, f}); segmentos deixam o arquivo ~10x menor
e a pontuação passa a comparar nota a nota.
"""
import warnings

import numpy as np

SR = 16000
HOP = 256              # 16 ms por quadro
QUADRO = HOP / SR


def _mediana_movel(x, k=7):
    from numpy.lib.stride_tricks import sliding_window_view
    r = k // 2
    pad = np.pad(x, r, constant_values=np.nan)
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', RuntimeWarning)
        return np.nanmedian(sliding_window_view(pad, k), axis=1)


def _corridas(q):
    """Sequências de quadros seguidos com a mesma nota: [início, fim (exclusivo), nota]."""
    runs = []
    n = len(q)
    i = 0
    while i < n:
        if np.isnan(q[i]):
            i += 1
            continue
        m = q[i]
        j = i + 1
        while j < n and q[j] == m:
            j += 1
        runs.append([i, j, int(m)])
        i = j
    return runs


def _juntar_iguais(runs, buraco=3):
    out = []
    for r in runs:
        if out and out[-1][2] == r[2] and r[0] - out[-1][1] <= buraco:
            out[-1][1] = r[1]
        else:
            out.append(list(r))
    return out


def _absorver_curtas(runs, minimo=5):
    """Notas muito curtas (vibrato, passagem) viram parte da vizinha mais parecida."""
    mudou = True
    while mudou:
        mudou = False
        out = []
        i = 0
        while i < len(runs):
            r = runs[i]
            dur = r[1] - r[0]
            if dur >= minimo:
                out.append(r)
                i += 1
                continue
            ant = out[-1] if out and r[0] - out[-1][1] <= 1 and abs(out[-1][2] - r[2]) <= 2 else None
            prox = runs[i + 1] if i + 1 < len(runs) and runs[i + 1][0] - r[1] <= 1 and abs(runs[i + 1][2] - r[2]) <= 2 else None
            if ant is not None and (prox is None or (ant[1] - ant[0]) >= (prox[1] - prox[0])):
                ant[1] = r[1]
                mudou = True
            elif prox is not None:
                prox[0] = r[0]
                mudou = True
            elif dur >= 4:
                out.append(r)
            else:
                mudou = True  # descarta ruído isolado
            i += 1
        runs = _juntar_iguais(out)
    return runs


PERIODICIDADE_MIN = 0.25   # CREPE: abaixo disso o quadro não conta como voz


def _f0_crepe(y):
    """Altura pelo CREPE (rede neural). Aguenta voz distorcida/empilhada e vazamento de instrumento,
    onde o pyin desiste (ex.: clímax de "the cure", 10 s sem nenhuma nota). None se não estiver instalado."""
    try:
        import torch
        import torchcrepe
    except Exception:
        return None
    x = torch.tensor(np.asarray(y, dtype=np.float32))[None]
    with torch.no_grad():
        f0, per = torchcrepe.predict(
            x, SR, HOP, 65.0, 1050.0, model='tiny', batch_size=512,
            device='cuda' if torch.cuda.is_available() else 'cpu', return_periodicity=True,
        )
    per = torchcrepe.filter.median(per, 3)
    f0 = f0[0].cpu().numpy()
    per = per[0].cpu().numpy()
    return f0, per >= PERIODICIDADE_MIN


def gerar_notas(y, log=print):
    """y: voz separada, mono, 16 kHz."""
    import librosa

    if len(y) < SR:
        return {'versao': 2, 'notas': []}
    r = _f0_crepe(y)
    if r is not None:
        f0, voiced = r
        metodo = 'crepe'
    else:
        f0, voiced, _prob = librosa.pyin(
            y, fmin=65.0, fmax=1050.0, sr=SR, frame_length=1024, hop_length=HOP,
            resolution=0.2, center=True,
        )
        metodo = 'pyin'
    rms = librosa.feature.rms(y=y, frame_length=1024, hop_length=HOP, center=True)[0]
    n = min(len(f0), len(rms))
    f0, voiced, rms = f0[:n], voiced[:n], rms[:n]

    pos = rms[rms > 1e-6]
    ref = np.percentile(pos, 95) if pos.size else 1.0
    db = 20 * np.log10(np.maximum(rms, 1e-9) / ref)
    ok = voiced & np.isfinite(f0) & (db > -30)

    midi = np.full(n, np.nan)
    midi[ok] = 69 + 12 * np.log2(f0[ok] / 440.0)
    suave = _mediana_movel(midi, 7)
    suave[~ok] = np.nan
    q = np.round(suave)

    runs = _juntar_iguais(_corridas(q))
    runs = _absorver_curtas(runs)
    notas = []
    for a, b, m in runs:
        if b - a < 6 or m < 36 or m > 96:   # < ~0,1 s ou fora da voz humana
            continue
        notas.append({'s': round(a * QUADRO, 2), 'e': round(b * QUADRO, 2), 'm': int(m)})
    log(f'Notas: {len(notas)} ({metodo}; quadros com voz: {int(ok.sum())}/{n})')
    # "metodo": o servidor refaz sozinho as notas de músicas antigas (pyin) quando entram na fila
    return {'versao': 2, 'metodo': metodo, 'notas': notas}
