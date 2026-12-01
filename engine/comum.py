"""Utilidades do motor: eventos para o servidor, log, ffmpeg e arquivos."""
import contextlib
import json
import os
import re
import subprocess
import sys
import time

import numpy as np

SEM_JANELA = 0x08000000 if os.name == 'nt' else 0  # CREATE_NO_WINDOW


# ------------------------------------------------------------------
# Comunicação com o servidor (stdout, linhas começando com @@)
# ------------------------------------------------------------------

def evento(tipo, **dados):
    print('@@' + json.dumps({'tipo': tipo, **dados}, ensure_ascii=False), flush=True)


class Progresso:
    """Converte o andamento de cada etapa (0-1) numa porcentagem total."""

    def __init__(self, etapas):
        total = float(sum(p for _, p in etapas)) or 1.0
        self.faixas = {}
        acc = 0.0
        for nome, peso in etapas:
            self.faixas[nome] = (acc / total * 100, (acc + peso) / total * 100)
            acc += peso
        self.ultimo = (-1, '')

    def __call__(self, etapa, frac, texto):
        a, b = self.faixas.get(etapa, (0, 100))
        pct = int(a + (b - a) * max(0.0, min(1.0, frac)))
        if (pct, texto) != self.ultimo:
            self.ultimo = (pct, texto)
            evento('progresso', pct=pct, etapa=texto)


class Log:
    def __init__(self, arquivo=None):
        self.arquivo = arquivo
        self.linhas = []

    def __call__(self, msg):
        linha = time.strftime('[%H:%M:%S] ') + str(msg)
        self.linhas.append(linha)
        try:
            print(linha, file=sys.stderr, flush=True)
        except Exception:
            pass

    def salvar(self, arquivo=None):
        destino = arquivo or self.arquivo
        if not destino:
            return
        try:
            with open(destino, 'a', encoding='utf-8') as f:
                f.write('\n'.join(self.linhas) + '\n')
            self.linhas = []
        except Exception:
            pass


def baixa_prioridade():
    """Processa com prioridade 'abaixo do normal' (os filhos herdam) para não travar o karaokê."""
    if os.name != 'nt':
        try:
            os.nice(5)
        except Exception:
            pass
        return
    try:
        import ctypes
        k = ctypes.windll.kernel32
        k.SetPriorityClass(k.GetCurrentProcess(), 0x00004000)  # BELOW_NORMAL_PRIORITY_CLASS
    except Exception:
        pass


@contextlib.contextmanager
def trava(nome, data_dir, esperando=None):
    """Um job por vez em cada recurso ('gpu' = separação, 'cpu' = notas e letra).
    Vários jobs rodam juntos, mas cada um em uma etapa diferente (esteira)."""
    pasta = os.path.join(data_dir, '.jobs')
    os.makedirs(pasta, exist_ok=True)
    f = open(os.path.join(pasta, nome + '.lock'), 'a+b')
    pegou = avisou = False
    try:
        while not pegou:
            try:
                if os.name == 'nt':
                    import msvcrt
                    f.seek(0)
                    msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
                else:
                    import fcntl
                    fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                pegou = True
            except OSError:
                if esperando and not avisou:
                    esperando()
                    avisou = True
                time.sleep(0.5)
        yield
    finally:
        if pegou and os.name == 'nt':
            try:
                import msvcrt
                f.seek(0)
                msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)
            except OSError:
                pass
        f.close()


# ------------------------------------------------------------------
# Configuração (dolloke.config.json, escrito pelo setup)
# ------------------------------------------------------------------

CONFIG_PADRAO = {
    'modelo': 'UVR-MDX-NET Inst HQ 3',
    'dispositivo': 'auto',      # auto | directml | cuda | cpu
    'whisper': True,            # conferir/transcrever letra com o whisper.cpp
    'threads': 4,
}


def ler_config(data_dir):
    cfg = dict(CONFIG_PADRAO)
    try:
        with open(os.path.join(data_dir, 'dolloke.config.json'), encoding='utf-8') as f:
            cfg.update(json.load(f))
    except Exception:
        pass
    return cfg


# ------------------------------------------------------------------
# Processos e ffmpeg
# ------------------------------------------------------------------

def rodar(cmd, timeout=None, cwd=None, env=None):
    r = subprocess.run(
        cmd, cwd=cwd, env=env, capture_output=True, timeout=timeout,
        creationflags=SEM_JANELA,
    )
    if r.returncode != 0:
        err = r.stderr.decode('utf-8', 'replace').strip().splitlines()[-6:]
        raise RuntimeError(f'{os.path.basename(str(cmd[0]))} falhou: ' + ' | '.join(err))
    return r


def ffmpeg(*args, timeout=600):
    return rodar(['ffmpeg', '-hide_banner', '-nostdin', '-y', '-v', 'error', *args], timeout=timeout)


def decodificar(caminho, sr=16000):
    """Áudio mono float32 na taxa pedida (via ffmpeg, aceita qualquer formato)."""
    r = rodar(['ffmpeg', '-hide_banner', '-nostdin', '-v', 'error', '-i', caminho,
               '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'], timeout=600)
    return np.frombuffer(r.stdout, dtype=np.float32).copy()


def para_wav(origem, destino, sr=44100, canais=2):
    ffmpeg('-i', origem, '-vn', '-ac', str(canais), '-ar', str(sr), '-c:a', 'pcm_s16le', destino)


def para_mp3(origem, destino, kbps=192, mono=False):
    args = ['-i', origem, '-vn']
    if mono:
        args += ['-ac', '1']
    ffmpeg(*args, '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', destino)


def mixar(a, b, destino):
    ffmpeg('-i', a, '-i', b, '-filter_complex', 'amix=inputs=2:normalize=0:duration=longest',
           '-ac', '2', '-ar', '44100', '-c:a', 'pcm_s16le', destino)


def medir_lufs(caminho):
    """Loudness integrado (EBU R128) em LUFS, ou None."""
    r = subprocess.run(
        ['ffmpeg', '-hide_banner', '-nostdin', '-nostats', '-i', caminho,
         '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'],
        capture_output=True, timeout=600, creationflags=SEM_JANELA,
    )
    achados = re.findall(r'I:\s+(-?\d+(?:\.\d+)?)\s+LUFS', r.stderr.decode('utf-8', 'replace'))
    if not achados:
        return None
    v = float(achados[-1])
    return None if v < -70 else round(v, 1)


def duracao(caminho):
    try:
        r = rodar(['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
                   '-of', 'default=nw=1:nk=1', caminho], timeout=60)
        return round(float(r.stdout.decode().strip()), 2)
    except Exception:
        return None


# ------------------------------------------------------------------
# Arquivos (a biblioteca fica no OneDrive: às vezes o arquivo está preso)
# ------------------------------------------------------------------

def substituir(origem, destino, tentativas=20):
    for i in range(tentativas):
        try:
            os.replace(origem, destino)
            return
        except PermissionError:
            if i == tentativas - 1:
                raise
            time.sleep(0.5)


def remover(caminho, tentativas=10):
    for i in range(tentativas):
        try:
            if os.path.exists(caminho):
                os.remove(caminho)
            return True
        except PermissionError:
            time.sleep(0.5)
    return False


def gravar_json(caminho, dados):
    tmp = caminho + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(dados, f, ensure_ascii=False, separators=(',', ':'))
    substituir(tmp, caminho)


def ler_json(caminho, padrao=None):
    try:
        with open(caminho, encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return padrao


def achar(pasta, base, exts):
    for ext in exts:
        p = os.path.join(pasta, base + ext)
        if os.path.isfile(p):
            return p
    return None


EXT_AUDIO = ('.mp3', '.m4a', '.ogg', '.opus', '.wav', '.flac', '.webm')
