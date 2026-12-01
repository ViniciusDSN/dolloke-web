# Dolloke - instalação / atualização no Windows
# Uso: powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
# Pode rodar de novo quando quiser: só instala o que falta (e atualiza o yt-dlp).
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$App     = Split-Path $PSScriptRoot -Parent           # dolloke-web
$Dados   = Split-Path $App -Parent                    # biblioteca, banco, config e separador
$Runner  = Join-Path $Dados 'uvr-headless-runner'
$Local   = Join-Path $env:LOCALAPPDATA 'Dolloke'
$Motor   = Join-Path $Local 'venv'
$Whisper = Join-Path $Local 'whisper'

function Passo($t) { Write-Host "`n==> $t" -ForegroundColor Cyan }
function Tem($cmd) { [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
function Rodar([string]$exe, [string[]]$argumentos) {
  & $exe @argumentos
  if ($LASTEXITCODE -ne 0) { throw "Falhou: $exe $($argumentos -join ' ')" }
}
function AtualizarPath {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
function Winget($id) {
  if (-not (Tem 'winget')) { throw "winget não encontrado. Instale '$id' na mão e rode de novo." }
  Rodar 'winget' @('install', '--id', $id, '-e', '--silent', '--accept-source-agreements', '--accept-package-agreements')
  AtualizarPath
}
function PythonVersao([string]$v) {
  $antes = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try {
    if (Tem 'py') {
      $exe = & py "-$v" -c "import sys; print(sys.executable)" 2>$null
      if ($LASTEXITCODE -eq 0 -and $exe) { return "$exe".Trim() }
    }
  } finally { $ErrorActionPreference = $antes }
  $cand = Join-Path $env:LOCALAPPDATA ('Programs\Python\Python' + $v.Replace('.', '') + '\python.exe')
  if (Test-Path $cand) { return $cand }
  return $null
}
function GarantirPython([string]$v) {
  $exe = PythonVersao $v
  if (-not $exe) { Winget "Python.Python.$v"; $exe = PythonVersao $v }
  if (-not $exe) { throw "Python $v não encontrado depois da instalação." }
  return $exe
}

# ------------------------------------------------------------------
Passo 'Programas básicos (Git, ffmpeg, Node.js)'
if (-not (Tem 'git')) { Winget 'Git.Git' }
if (-not (Tem 'ffmpeg')) { Winget 'Gyan.FFmpeg' }
$nodeMaior = 0
if (Tem 'node') { $nodeMaior = [int]((& node -v).TrimStart('v').Split('.')[0]) }
if ($nodeMaior -lt 22) { Winget 'OpenJS.NodeJS.LTS' }   # node:sqlite precisa do Node 22.13+

# ------------------------------------------------------------------
$gpus = (@(Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name })) -join ' | '
if ($gpus -match 'NVIDIA') { $gpu = 'cuda' }
elseif ($gpus -match 'AMD|Radeon|Arc') { $gpu = 'directml' }
else { $gpu = 'cpu' }

Passo "Separador de voz (uvr-headless-runner, Python 3.9) - placa: $gpus -> $gpu"
if (-not (Test-Path (Join-Path $Runner 'mdx_headless_runner.py'))) {
  Rodar 'git' @('clone', '--depth', '1', 'https://github.com/chyinan/uvr-headless-runner.git', $Runner)
}
$py39 = GarantirPython '3.9'
$rpy = Join-Path $Runner 'venv\Scripts\python.exe'
if (-not (Test-Path $rpy)) { Rodar $py39 @('-m', 'venv', (Join-Path $Runner 'venv')) }
Rodar $rpy @('-m', 'pip', 'install', '-q', '--upgrade', 'pip')
switch ($gpu) {
  'directml' {
    # AMD / Intel Arc: DirectML (testado na RX 9060 XT)
    Rodar $rpy @('-m', 'pip', 'install', '-q', 'torch==2.4.1', 'torchvision==0.19.1', 'torch-directml==0.2.5.dev240914')
  }
  'cuda' {
    # NVIDIA: CUDA 12.8 para RTX 50, 12.6 para as anteriores (não testado aqui)
    $cu = 'cu126'; if ($gpus -match 'RTX 50') { $cu = 'cu128' }
    Rodar $rpy @('-m', 'pip', 'install', '-q', 'torch==2.8.0', 'torchvision==0.23.0', '--index-url', "https://download.pytorch.org/whl/$cu")
  }
  default {
    Rodar $rpy @('-m', 'pip', 'install', '-q', 'torch==2.8.0', 'torchvision==0.23.0', '--index-url', 'https://download.pytorch.org/whl/cpu')
  }
}
Rodar $rpy @('-m', 'pip', 'install', '-q', '-r', (Join-Path $Runner 'requirements.txt'))

# ------------------------------------------------------------------
Passo 'Motor (Python 3.12: download, notas, letra, volume)'
$py312 = GarantirPython '3.12'
$mpy = Join-Path $Motor 'Scripts\python.exe'
if (-not (Test-Path $mpy)) {
  New-Item -ItemType Directory -Force $Local | Out-Null
  Rodar $py312 @('-m', 'venv', $Motor)
}
Rodar $mpy @('-m', 'pip', 'install', '-q', '--upgrade', 'pip')
Rodar $mpy @('-m', 'pip', 'install', '-q', 'torch==2.8.0', 'torchaudio==2.8.0', '--index-url', 'https://download.pytorch.org/whl/cpu')
Rodar $mpy @('-m', 'pip', 'install', '-q', 'librosa==1.0.1', 'numpy==2.3.5', 'scipy==1.18.1', 'soundfile==0.14.0', 'numba==0.68.1', 'Unidecode==1.4.0')
Rodar $mpy @('-m', 'pip', 'install', '-q', '-U', 'yt-dlp', 'yt-dlp-ejs')

# ------------------------------------------------------------------
Passo 'Whisper (whisper.cpp + modelo large-v3-turbo)'
New-Item -ItemType Directory -Force $Whisper | Out-Null
if (-not (Test-Path (Join-Path $Whisper 'whisper-cli.exe'))) {
  $rel = Invoke-RestMethod 'https://api.github.com/repos/ggml-org/whisper.cpp/releases/latest' -Headers @{ 'User-Agent' = 'dolloke-setup' }
  $asset = $rel.assets | Where-Object { $_.name -eq 'whisper-blas-bin-x64.zip' } | Select-Object -First 1
  if (-not $asset) { $asset = $rel.assets | Where-Object { $_.name -eq 'whisper-bin-x64.zip' } | Select-Object -First 1 }
  if (-not $asset) { throw 'Não achei o whisper.cpp para Windows na última versão do GitHub.' }
  $tmp = Join-Path $env:TEMP ('dolloke-whisper-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Force $tmp | Out-Null
  try {
    $zip = Join-Path $tmp 'whisper.zip'
    Invoke-WebRequest $asset.browser_download_url -OutFile $zip -UseBasicParsing
    Expand-Archive $zip (Join-Path $tmp 'x') -Force
    $cli = Get-ChildItem (Join-Path $tmp 'x') -Recurse -Filter 'whisper-cli.exe' | Select-Object -First 1
    if (-not $cli) { throw 'O zip do whisper.cpp não tem whisper-cli.exe.' }
    Copy-Item (Join-Path $cli.DirectoryName '*') $Whisper -Recurse -Force
  } finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}
$modelo = Join-Path $Whisper 'ggml-large-v3-turbo-q5_0.bin'
if (-not (Test-Path $modelo)) {
  Write-Host '   baixando o modelo (~570 MB)...'
  Invoke-WebRequest 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin' -OutFile "$modelo.part" -UseBasicParsing
  Move-Item "$modelo.part" $modelo -Force
}

# ------------------------------------------------------------------
Passo 'Configuração'
$cfg = Join-Path $Dados 'dolloke.config.json'
if (-not (Test-Path $cfg)) {
  $threads = [Math]::Max(2, [Math]::Min(6, [Environment]::ProcessorCount - 2))
  [IO.File]::WriteAllText($cfg, '{ "modelo": "UVR-MDX-NET Inst HQ 3", "dispositivo": "auto", "whisper": true, "threads": ' + $threads + ' }')
  Write-Host "   criado $cfg"
} else { Write-Host "   mantido $cfg" }

# ------------------------------------------------------------------
$ip = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' -and $_.AddressState -eq 'Preferred' } |
  Select-Object -First 1).IPAddress

Passo 'Certificado HTTPS (o celular só libera o microfone com HTTPS)'
$certs = Join-Path $App 'certificates'
if (-not (Test-Path (Join-Path $certs 'localhost.pem'))) {
  $openssl = @((Join-Path $env:ProgramFiles 'Git\mingw64\bin\openssl.exe'), (Join-Path $env:ProgramFiles 'Git\usr\bin\openssl.exe')) |
    Where-Object { Test-Path $_ } | Select-Object -First 1
  if ($openssl) {
    New-Item -ItemType Directory -Force $certs | Out-Null
    $san = 'subjectAltName=DNS:localhost,IP:127.0.0.1'
    if ($ip) { $san += ",IP:$ip" }
    Rodar $openssl @('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '825', '-subj', '/CN=Dolloke', '-addext', $san,
      '-keyout', (Join-Path $certs 'localhost-key.pem'), '-out', (Join-Path $certs 'localhost.pem'))
  } else { Write-Host '   openssl não encontrado: rode "npm run dev" uma vez para gerar o certificado.' -ForegroundColor Yellow }
} else { Write-Host '   já existe' }

Passo 'Site (dependências do Node e build)'
Push-Location $App
try {
  Rodar 'npm.cmd' @('install', '--no-fund', '--no-audit')
  Rodar 'npm.cmd' @('run', 'build')
} finally { Pop-Location }

Write-Host "`nPronto! Para abrir o Dolloke:" -ForegroundColor Green
Write-Host "   cd `"$App`""
Write-Host '   npm start        (dia a dia, mais leve)'
Write-Host '   npm run dev      (só para mexer no código)'
Write-Host '   PC:       https://localhost:3000'
if ($ip) {
  Write-Host "   Celular:  https://${ip}:3000  (aceite o aviso do certificado na primeira vez)"
  Write-Host "   TV:       http://${ip}:3001"
}
Write-Host "   Separação de voz em: $gpu"
