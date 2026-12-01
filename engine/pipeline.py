"""Motor do Dolloke: baixa, separa a voz, gera o gabarito de notas, sincroniza a letra e mede o volume.

Uso: python pipeline.py <job.json>   (o servidor chama, um job por vez)
Protocolo: linhas '@@{json}' no stdout (progresso / fim / erro); log detalhado no stderr
e em biblioteca/<música>/processamento.log.
"""
import collections
import concurrent.futures
import glob
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import traceback
import urllib.parse
import urllib.request

AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

from comum import (  # noqa: E402
    EXT_AUDIO, SEM_JANELA, Log, Progresso, achar, baixa_prioridade, decodificar, duracao, evento,
    ffmpeg, gravar_json, ler_config, ler_json, medir_lufs, mixar, para_mp3, para_wav, remover, substituir,
    trava,
)
import letra as mod_letra  # noqa: E402
import notas as mod_notas  # noqa: E402

VERSAO_PIPELINE = 2
WHISPER_DIR = os.environ.get('DOLLOKE_WHISPER_DIR') or os.path.join(
    os.environ.get('LOCALAPPDATA', os.path.expanduser('~')), 'Dolloke', 'whisper')
EXT_ORIGINAL = ('.webm', '.m4a', '.opus', '.ogg', '.mp3', '.wav', '.flac', '.aac')


# ------------------------------------------------------------------
# Download
# ------------------------------------------------------------------

YTDLP_MARCA = os.path.join(os.environ.get('LOCALAPPDATA', os.path.expanduser('~')), 'Dolloke', 'yt-dlp.atualizado')
YTDLP_INTERVALO = 3 * 24 * 3600


def atualizar_ytdlp(log, prog=None, forcar=False):
    """O YouTube muda direto e yt-dlp velho para de baixar: atualiza a cada 3 dias,
    ou na hora quando um download falha. Devolve True se instalou uma versão nova."""
    if not forcar:
        try:
            if time.time() - os.path.getmtime(YTDLP_MARCA) < YTDLP_INTERVALO:
                return False
        except OSError:
            pass
    if prog:
        prog('baixar', 0, 'Atualizando o yt-dlp')
    try:
        os.makedirs(os.path.dirname(YTDLP_MARCA), exist_ok=True)
        with open(YTDLP_MARCA, 'w', encoding='utf-8') as f:  # marca antes: sem internet não tenta a cada música
            f.write(time.strftime('%Y-%m-%d %H:%M'))
        r = subprocess.run(
            [sys.executable, '-I', '-m', 'pip', 'install', '-U', '--disable-pip-version-check', 'yt-dlp', 'yt-dlp-ejs'],
            capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=240, creationflags=SEM_JANELA)
    except Exception as e:
        log(f'Não deu para atualizar o yt-dlp: {e}')
        return False
    if r.returncode != 0:
        log('Não deu para atualizar o yt-dlp: ' + (r.stderr or r.stdout).strip()[-300:])
        return False
    novo = 'Successfully installed' in r.stdout
    log('yt-dlp atualizado' if novo else 'yt-dlp já estava na última versão')
    return novo


def baixar(job, trab, prog, log):
    atualizar_ytdlp(log, prog)
    try:
        return baixar_uma_vez(job, trab, prog, log)
    except RuntimeError as e:
        if not str(e).startswith('Falha ao baixar do YouTube') or not atualizar_ytdlp(log, prog, forcar=True):
            raise
        for f in glob.glob(os.path.join(trab, 'original.*')) + glob.glob(os.path.join(trab, 'capa.*')):
            remover(f)
        log('Tentando de novo com o yt-dlp novo')
        return baixar_uma_vez(job, trab, prog, log)


def baixar_uma_vez(job, trab, prog, log):
    cmd = [
        sys.executable, '-I', '-m', 'yt_dlp', '--no-playlist', '--newline', '--no-part',
        '--js-runtimes', 'node', '-f', 'bestaudio/best',
        '--write-thumbnail', '--convert-thumbnails', 'jpg', '--write-info-json',
        '-o', os.path.join(trab, 'original.%(ext)s'),
        '-o', 'thumbnail:' + os.path.join(trab, 'capa.%(ext)s'),
        '-o', 'infojson:' + os.path.join(trab, 'meta'),
        job['ytUrl'],
    ]
    p = subprocess.Popen(cmd, cwd=AQUI, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                         encoding='utf-8', errors='replace', creationflags=SEM_JANELA)
    vigia = threading.Timer(900, p.kill)
    vigia.start()
    fim = collections.deque(maxlen=15)
    for linha in p.stdout:
        linha = linha.strip()
        if not linha:
            continue
        fim.append(linha)
        m = re.search(r'\[download\]\s+(\d+(?:\.\d+)?)%', linha)
        if m:
            prog('baixar', float(m.group(1)) / 100, 'Baixando do YouTube')
    p.wait()
    vigia.cancel()
    if p.returncode != 0:
        erros = [l for l in fim if 'ERROR' in l] or list(fim)[-2:]
        raise RuntimeError('Falha ao baixar do YouTube: ' + ' | '.join(erros[-2:]))
    original = next((f for f in sorted(glob.glob(os.path.join(trab, 'original.*')))
                     if f.lower().endswith(EXT_ORIGINAL)), None)
    if not original:
        raise RuntimeError('O download terminou mas o áudio não apareceu')
    meta_arq = os.path.join(trab, 'meta.info.json')
    meta = ler_json(meta_arq, {}) or {}
    remover(meta_arq)
    log(f"Baixado: {os.path.basename(original)} ({os.path.getsize(original) / 1e6:.1f} MB)")
    return original, meta


def baixar_capa(url, destino, log):
    """Capa de reserva (quando o yt-dlp não trouxe): só de servidores de imagem do YouTube."""
    try:
        host = urllib.parse.urlparse(url).hostname or ''
        if not url.startswith('https://') or not host.endswith(('ytimg.com', 'ggpht.com', 'googleusercontent.com')):
            return False
        req = urllib.request.Request(url, headers={'User-Agent': 'Dolloke/2.0'})
        with urllib.request.urlopen(req, timeout=10) as r:
            dados = r.read(5_000_000)
        tmp = destino + '.baixada'
        with open(tmp, 'wb') as f:
            f.write(dados)
        ffmpeg('-i', tmp, '-frames:v', '1', destino)
        remover(tmp)
        return True
    except Exception as e:
        log(f'Capa de reserva falhou: {e}')
        return False


# ------------------------------------------------------------------
# Separação (uvr-headless-runner, Python 3.9 com DirectML/CUDA)
# ------------------------------------------------------------------

def flags_dispositivo(cfg, runner_dir):
    d = cfg.get('dispositivo', 'auto')
    if d == 'auto':
        sp = os.path.join(runner_dir, 'venv', 'Lib', 'site-packages')
        if os.path.isdir(os.path.join(sp, 'torch_directml')):
            d = 'directml'
        elif glob.glob(os.path.join(sp, 'torch', 'lib', 'cudart*')) or os.path.isdir(os.path.join(sp, 'nvidia', 'cuda_runtime')):
            d = 'cuda'
        else:
            d = 'cpu'
    return d, {'directml': ['--gpu', '--directml'], 'cuda': ['--gpu'], 'cpu': ['--cpu']}.get(d, ['--cpu'])


def separar(entrada, saida, cfg, runner_dir, prog, log):
    py = os.path.join(runner_dir, 'venv', 'Scripts', 'python.exe') if os.name == 'nt' else os.path.join(runner_dir, 'venv', 'bin', 'python')
    script = os.path.join(runner_dir, 'mdx_headless_runner.py')
    if not (os.path.isfile(py) and os.path.isfile(script)):
        raise RuntimeError(f'Separador não encontrado em {runner_dir} (rode scripts\\setup.ps1)')
    os.makedirs(saida, exist_ok=True)
    disp, flags = flags_dispositivo(cfg, runner_dir)
    cmd = [py, script, '-m', cfg['modelo'], '-i', entrada, '-o', saida, *flags]
    with trava('gpu', cfg['_dataDir'], lambda: prog('separar', 0, 'Esperando a placa de vídeo (outra música separando)')):
        return _separar(cmd, saida, cfg, runner_dir, disp, prog, log)


def _separar(cmd, saida, cfg, runner_dir, disp, prog, log):
    env = dict(os.environ, PYTHONIOENCODING='utf-8', PYTHONUTF8='1')
    t0 = time.time()
    p = subprocess.Popen(cmd, cwd=runner_dir, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                         encoding='utf-8', errors='replace', creationflags=SEM_JANELA)
    vigia = threading.Timer(1800, p.kill)
    vigia.start()
    fim = collections.deque(maxlen=20)
    for linha in p.stdout:
        linha = linha.strip()
        if not linha:
            continue
        fim.append(linha)
        m = re.search(r'(\d{1,3}(?:\.\d+)?)\s*%', linha)
        if m:
            prog('separar', min(1.0, float(m.group(1)) / 100), 'Separando a voz')
    p.wait()
    vigia.cancel()
    if p.returncode != 0:
        raise RuntimeError('Erro na separação: ' + ' | '.join(list(fim)[-3:]))

    vocal = inst = None
    for f in os.listdir(saida):
        if not f.lower().endswith(('.wav', '.flac', '.mp3')):
            continue
        low = f.lower()
        if 'instrumental' in low or 'no vocal' in low or 'no_vocal' in low:
            inst = os.path.join(saida, f)
        elif 'vocal' in low:
            vocal = os.path.join(saida, f)
    if not (vocal and inst):
        raise RuntimeError('A separação não gerou voz e instrumental: ' + ' | '.join(list(fim)[-3:]))
    if _parece_trocado(vocal, inst):
        log('Separação: o modelo rotulou voz e instrumental trocados; corrigido')
        vocal, inst = inst, vocal
    log(f"Separação: {time.time() - t0:.0f}s ({cfg['modelo']}, {disp})")
    return vocal, inst


def _graves(caminho):
    """Fração da energia entre 30 e 150 Hz (baixo e bumbo) num trecho de até 60 s."""
    import numpy as np
    import soundfile as sf
    info = sf.info(caminho)
    ini = int(min(30.0, max(0.0, info.duration - 60.0)) * info.samplerate)
    y, sr = sf.read(caminho, dtype='float32', start=ini, frames=int(60 * info.samplerate))
    if y.ndim == 2:
        y = y.mean(axis=1)
    if len(y) < sr:
        return None
    S = np.abs(np.fft.rfft(y)) ** 2
    fr = np.fft.rfftfreq(len(y), 1 / sr)
    total = S[fr > 30].sum()
    return float(S[(fr > 30) & (fr < 150)].sum() / total) if total > 0 else None


def _parece_trocado(vocal, inst):
    """Alguns modelos (ex.: Inst HQ 4/5) saem com os nomes invertidos. A voz quase não tem graves;
    o instrumental tem baixo e bumbo. Só troca quando a diferença é gritante."""
    try:
        gv, gi = _graves(vocal), _graves(inst)
    except Exception:
        return False
    return gv is not None and gi is not None and gv > 0.1 and gi < 0.02


# ------------------------------------------------------------------
# Letra
# ------------------------------------------------------------------

def etapa_letra(y, texto, pasta, trab, cfg, prog, log):
    """Gera letra.json na pasta (se der). Devolve o resumo para o info.json."""
    def rodar_whisper():
        try:
            if mod_letra.whisper_na_gpu(WHISPER_DIR):
                # GPU é uma por vez: Whisper (Vulkan) junto com a separação (DirectML) trava os dois
                with trava('gpu', cfg['_dataDir']):
                    return mod_letra.whisper_segmentos(y, WHISPER_DIR, max(4, int(cfg.get('threads', 4)) + 2), log, trab)
            return mod_letra.whisper_segmentos(y, WHISPER_DIR, max(4, int(cfg.get('threads', 4)) + 2), log, trab)
        except Exception as e:
            log(f'Whisper falhou: {e}')
            return None

    # O Whisper roda ao mesmo tempo que o alinhamento quando vai ser preciso com certeza
    # (sem letra sincronizada) ou quando está na placa de vídeo (não disputa a CPU).
    pool = concurrent.futures.ThreadPoolExecutor(max_workers=1)
    futuro = []

    def iniciar_whisper():
        if not futuro and cfg.get('whisper', True):
            futuro.append(pool.submit(rodar_whisper))

    def whisper():
        if not cfg.get('whisper', True):
            return None
        prog('letra', 0.5, 'Conferindo a letra (Whisper)')
        iniciar_whisper()
        return futuro[0].result()

    if not mod_letra.eh_lrc(texto or '') or mod_letra.whisper_na_gpu(WHISPER_DIR):
        iniciar_whisper()

    t0 = time.time()
    try:
        res = mod_letra.alinhar_letra(
            y, texto, log, threads=cfg.get('threads', 4), whisper=whisper,
            progresso=lambda f: prog('letra', f * 0.9, 'Sincronizando a letra palavra por palavra'),
            fonte='lrclib',
        )
    except Exception as e:
        log(f'Alinhamento da letra falhou: {e}\n{traceback.format_exc(limit=3)}')
        return None
    finally:
        pool.shutdown(wait=True)
    if not res:
        log('Sem letra para alinhar')
        return None
    gravar_json(os.path.join(pasta, 'letra.json'), res)
    if res['fonte'] == 'whisper' and not os.path.exists(os.path.join(pasta, 'letra.lrc')):
        with open(os.path.join(pasta, 'letra.lrc'), 'w', encoding='utf-8') as f:
            f.write(mod_letra.gerar_lrc(res['linhas']))
    log(f'Letra pronta em {time.time() - t0:.0f}s')
    v = res['verificacao']
    return {
        'fonte': res['fonte'],
        'porPalavra': any('words' in l for l in res['linhas']),
        'verificacao': {k: v[k] for k in ('status', 'similaridade') if v.get(k) is not None},
    }


def ler_letra(pasta):
    for nome in ('letra.lrc', 'letra.txt'):
        p = os.path.join(pasta, nome)
        if os.path.isfile(p):
            with open(p, encoding='utf-8', errors='replace') as f:
                txt = f.read()
            if txt.strip():
                return txt
    return ''


# ------------------------------------------------------------------
# Fluxos
# ------------------------------------------------------------------

def limpar(d):
    return {k: v for k, v in d.items() if v is not None}


def nova_musica(job, cfg):
    data_dir = job['dataDir']
    song_id = job['songId']
    destino = os.path.join(data_dir, 'biblioteca', song_id)
    trab = os.path.join(data_dir, '.jobs', job['jobId'] + '_trab')
    shutil.rmtree(trab, ignore_errors=True)
    os.makedirs(trab)
    os.makedirs(destino, exist_ok=True)
    log = Log(os.path.join(destino, 'processamento.log'))
    log(f"=== Nova música: {job.get('titulo')} ({job['ytUrl']}) ===")
    prog = Progresso([('baixar', 12), ('separar', 40), ('notas', 14), ('letra', 26), ('final', 8)])
    try:
        prog('baixar', 0, 'Baixando do YouTube')
        original, meta = baixar(job, trab, prog, log)

        prog('separar', 0, 'Preparando o áudio')
        wav = os.path.join(trab, 'entrada.wav')
        para_wav(original, wav)
        vocal_wav, inst_wav = separar(wav, os.path.join(trab, 'sep'), cfg, job['runnerDir'], prog, log)
        remover(wav)

        # MP3, volume e capa (leves) rodam enquanto as notas e a letra são feitas
        inst_mp3 = os.path.join(trab, 'instrumental.mp3')
        voc_mp3 = os.path.join(trab, 'vocal.mp3')
        capa = os.path.join(trab, 'capa.jpg')

        def finalizar_audio():
            para_mp3(inst_wav, inst_mp3, 192)
            para_mp3(vocal_wav, voc_mp3, 128, mono=True)
            if not os.path.isfile(capa) and job.get('capaUrl'):
                baixar_capa(job['capaUrl'], capa, log)
            return medir_lufs(inst_mp3)

        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
            audio = pool.submit(finalizar_audio)

            with trava('cpu', data_dir, lambda: prog('notas', 0, 'Esperando a vez (outra música na letra)')):
                prog('notas', 0, 'Gerando o gabarito de notas')
                y = decodificar(vocal_wav, 16000)
                gravar_json(os.path.join(trab, 'notas.json'), mod_notas.gerar_notas(y, log))

                prog('letra', 0, 'Sincronizando a letra')
                lrc = job.get('lrc') or ''
                if lrc.strip():
                    nome = 'letra.lrc' if mod_letra.eh_lrc(lrc) else 'letra.txt'
                    with open(os.path.join(trab, nome), 'w', encoding='utf-8') as f:
                        f.write(lrc)
                info_letra = etapa_letra(y, lrc, trab, trab, cfg, prog, log)

            prog('final', 0, 'Finalizando')
            lufs = audio.result()

        # tudo para a pasta da música; os áudios por último (a música só fica "pronta" com eles)
        if info_letra is None and os.path.exists(os.path.join(destino, 'letra.json')):
            substituir(os.path.join(destino, 'letra.json'), os.path.join(destino, 'letra.antiga.json'))
        for nome in ('notas.json', 'letra.lrc', 'letra.txt', 'letra.json', 'capa.jpg'):
            if os.path.isfile(os.path.join(trab, nome)):
                substituir(os.path.join(trab, nome), os.path.join(destino, nome))
        for antigo in glob.glob(os.path.join(destino, 'original.*')):
            remover(antigo)
        substituir(original, os.path.join(destino, 'original' + os.path.splitext(original)[1].lower()))

        info = ler_json(os.path.join(destino, 'info.json'), {}) or {}
        info.update(limpar({
            'id': song_id,
            'titulo': job.get('titulo'),
            'artista': job.get('artista') or meta.get('artist') or info.get('artista'),
            'ytId': job.get('ytId'),
            'ytUrl': job.get('ytUrl'),
            'canal': meta.get('uploader'),
            'duracao': meta.get('duration') or duracao(inst_mp3),
            'criadoEm': info.get('criadoEm') or int(time.time() * 1000),
            'versaoPipeline': VERSAO_PIPELINE,
            'modelo': cfg['modelo'],
            'lufs': lufs,
            'letra': info_letra,
        }))
        gravar_json(os.path.join(destino, 'info.json'), info)

        for base in ('instrumental', 'vocal'):
            for ext in ('.wav', '.flac'):
                remover(os.path.join(destino, base + ext))
        substituir(inst_mp3, os.path.join(destino, 'instrumental.mp3'))
        substituir(voc_mp3, os.path.join(destino, 'vocal.mp3'))
        remover(os.path.join(destino, 'erro.json'))
        log('=== Pronto ===')
        prog('final', 1, 'Pronto')
        evento('fim', songId=song_id)
    finally:
        log.salvar()
        shutil.rmtree(trab, ignore_errors=True)


def reprocessar(job, cfg):
    data_dir = job['dataDir']
    song_id = job['songId']
    pasta = os.path.join(data_dir, 'biblioteca', song_id)
    if not os.path.isdir(pasta):
        raise RuntimeError('Música não encontrada')
    etapas = set(job.get('etapas') or [])
    if 'separar' in etapas:
        etapas |= {'notas', 'letra', 'volume'}   # voz nova: refaz o resto
    trab = os.path.join(data_dir, '.jobs', job['jobId'] + '_trab')
    shutil.rmtree(trab, ignore_errors=True)
    os.makedirs(trab)
    log = Log(os.path.join(pasta, 'processamento.log'))
    log(f"=== Reprocessando ({', '.join(sorted(etapas))}) ===")
    pesos = [(e, p) for e, p in (('separar', 45), ('volume', 10), ('notas', 15), ('letra', 30)) if e in etapas]
    prog = Progresso(pesos or [('volume', 1)])
    info = ler_json(os.path.join(pasta, 'info.json'), {}) or {}
    cache = {}

    def voz16():
        if 'y' not in cache:
            arq = achar(pasta, 'vocal', EXT_AUDIO)
            if not arq:
                raise RuntimeError('Arquivo de voz não encontrado')
            cache['y'] = decodificar(arq, 16000)
        return cache['y']

    try:
        if 'separar' in etapas:
            prog('separar', 0, 'Preparando o áudio')
            wav = os.path.join(trab, 'entrada.wav')
            original = achar(pasta, 'original', EXT_ORIGINAL) or achar(pasta, 'audio_original', EXT_ORIGINAL)
            url = info.get('ytUrl') or (f"https://www.youtube.com/watch?v={info['ytId']}" if info.get('ytId') else None)
            if not original and url:
                # sem o original salvo: baixa de novo do mesmo vídeo (melhor que separar a mistura antiga)
                try:
                    prog('separar', 0, 'Baixando o áudio original de novo')
                    baixado, _ = baixar({'ytUrl': url}, trab, lambda *_: None, log)
                    original = os.path.join(pasta, 'original' + os.path.splitext(baixado)[1].lower())
                    substituir(baixado, original)
                    for extra in glob.glob(os.path.join(trab, 'capa.*')):
                        remover(extra)
                except Exception as e:
                    log(f'Não deu para baixar o original de novo ({str(e)[:200]}); usando a mistura')
                    original = None
            if original:
                para_wav(original, wav)
            else:
                inst = achar(pasta, 'instrumental', EXT_AUDIO)
                voc = achar(pasta, 'vocal', EXT_AUDIO)
                if not (inst and voc):
                    raise RuntimeError('Sem áudio para separar')
                log('Sem o áudio original: separando a mistura instrumental + voz')
                mixar(inst, voc, wav)
            vocal_wav, inst_wav = separar(wav, os.path.join(trab, 'sep'), cfg, job['runnerDir'], prog, log)
            inst_mp3 = os.path.join(trab, 'instrumental.mp3')
            voc_mp3 = os.path.join(trab, 'vocal.mp3')
            para_mp3(inst_wav, inst_mp3, 192)
            para_mp3(vocal_wav, voc_mp3, 128, mono=True)
            cache['y'] = decodificar(vocal_wav, 16000)
            for base in ('instrumental', 'vocal'):
                for ext in ('.wav', '.flac'):
                    remover(os.path.join(pasta, base + ext))
            substituir(inst_mp3, os.path.join(pasta, 'instrumental.mp3'))
            substituir(voc_mp3, os.path.join(pasta, 'vocal.mp3'))
            info['modelo'] = cfg['modelo']
            info['versaoPipeline'] = VERSAO_PIPELINE

        if 'volume' in etapas:
            prog('volume', 0, 'Medindo o volume')
            # músicas antigas em WAV viram MP3 (10x menores, carregam rápido na TV)
            for base, kbps, mono in (('instrumental', 192, False), ('vocal', 128, True)):
                wav = achar(pasta, base, ('.wav', '.flac'))
                if wav:
                    if base == 'vocal':
                        cache.setdefault('y', decodificar(wav, 16000))
                    mp3 = os.path.join(trab, base + '.mp3')
                    para_mp3(wav, mp3, kbps, mono=mono)
                    substituir(mp3, os.path.join(pasta, base + '.mp3'))
                    remover(wav)
                    log(f'{os.path.basename(wav)} convertido para MP3')
            inst = achar(pasta, 'instrumental', EXT_AUDIO)
            if inst:
                info['lufs'] = medir_lufs(inst)
                if not info.get('duracao'):
                    info['duracao'] = duracao(inst)
                log(f"Volume: {info['lufs']} LUFS")
            prog('volume', 1, 'Volume medido')

        if etapas & {'notas', 'letra'}:
            with trava('cpu', data_dir, lambda: prog(min(etapas & {'notas', 'letra'}), 0, 'Esperando a vez (outra música na letra)')):
                if 'notas' in etapas:
                    prog('notas', 0, 'Gerando o gabarito de notas')
                    gravar_json(os.path.join(pasta, 'notas.json'), mod_notas.gerar_notas(voz16(), log))
                    info['notasVersao'] = 2

                if 'letra' in etapas:
                    prog('letra', 0, 'Sincronizando a letra')
                    texto = ler_letra(pasta)
                    resumo = etapa_letra(voz16(), texto, pasta, trab, cfg, prog, log)
                    if resumo:
                        info['letra'] = resumo

        info['id'] = song_id
        gravar_json(os.path.join(pasta, 'info.json'), limpar(info))
        log('=== Pronto ===')
        evento('fim', songId=song_id)
    finally:
        log.salvar()
        shutil.rmtree(trab, ignore_errors=True)


def main():
    if len(sys.argv) < 2:
        print('uso: pipeline.py <job.json>', file=sys.stderr)
        return 2
    try:
        sys.stdout.reconfigure(encoding='utf-8')
        sys.stderr.reconfigure(encoding='utf-8')
    except Exception:
        pass
    job = ler_json(sys.argv[1])
    if not job:
        evento('erro', msg='Arquivo do job inválido')
        return 2
    baixa_prioridade()
    cfg = ler_config(job['dataDir'])
    cfg['_dataDir'] = job['dataDir']
    try:
        if job.get('tipo') == 'baixar':
            nova_musica(job, cfg)
        elif job.get('tipo') == 'reprocessar':
            reprocessar(job, cfg)
        else:
            raise RuntimeError(f"Tipo de job desconhecido: {job.get('tipo')}")
        return 0
    except Exception as e:
        traceback.print_exc()
        evento('erro', msg=str(e)[:400])
        return 1


if __name__ == '__main__':
    sys.exit(main())
