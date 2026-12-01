# Dolloke - instala o Whisper (whisper.cpp + modelo large-v3-turbo)
# Chamado pelo setup.ps1; dá para rodar sozinho:
#   powershell -ExecutionPolicy Bypass -File scripts\whisper.ps1 [-Destino <pasta>] [-Gpu directml|cuda|cpu]
# 1. Versão para a CPU (zip oficial do GitHub).
# 2. Placa AMD/Intel: compila a versão Vulkan (placa de vídeo, ~5x mais rápida) em <Destino>\vulkan,
#    se o PC tiver o compilador C++ (Visual Studio Build Tools) e o Vulkan SDK. Sem eles, fica na CPU.
param(
  [string]$Destino = (Join-Path $env:LOCALAPPDATA 'Dolloke\whisper'),
  [string]$Gpu = 'cpu'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

New-Item -ItemType Directory -Force $Destino | Out-Null
$cabecalho = @{ 'User-Agent' = 'dolloke-setup' }

# a versão mais nova que tem o zip para Windows (algumas versões saem sem os binários)
function ReleaseComZip {
  $rels = Invoke-RestMethod 'https://api.github.com/repos/ggml-org/whisper.cpp/releases?per_page=15' -Headers $cabecalho
  foreach ($r in $rels) {
    foreach ($nome in @('whisper-blas-bin-x64.zip', 'whisper-bin-x64.zip')) {
      $a = $r.assets | Where-Object { $_.name -eq $nome } | Select-Object -First 1
      if ($a) { return @{ tag = $r.tag_name; url = $a.browser_download_url } }
    }
  }
  throw 'Não achei o whisper.cpp para Windows nas últimas versões do GitHub.'
}

# ---------------- CPU ----------------
if (-not (Test-Path (Join-Path $Destino 'whisper-cli.exe'))) {
  $rel = ReleaseComZip
  Write-Host "   whisper.cpp $($rel.tag) (CPU)"
  $tmp = Join-Path $env:TEMP ('dolloke-whisper-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Force $tmp | Out-Null
  try {
    $zip = Join-Path $tmp 'whisper.zip'
    Invoke-WebRequest $rel.url -OutFile $zip -UseBasicParsing
    Expand-Archive $zip (Join-Path $tmp 'x') -Force
    $cli = Get-ChildItem (Join-Path $tmp 'x') -Recurse -Filter 'whisper-cli.exe' | Select-Object -First 1
    if (-not $cli) { throw 'O zip do whisper.cpp não tem whisper-cli.exe.' }
    Copy-Item (Join-Path $cli.DirectoryName '*') $Destino -Recurse -Force
  } finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
} else { Write-Host '   versão CPU já instalada' }

# ---------------- modelo ----------------
$modelo = Join-Path $Destino 'ggml-large-v3-turbo-q5_0.bin'
if (-not (Test-Path $modelo)) {
  Write-Host '   baixando o modelo (~570 MB)...'
  Invoke-WebRequest 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin' -OutFile "$modelo.part" -UseBasicParsing
  Move-Item "$modelo.part" $modelo -Force
}

# ---------------- GPU (Vulkan) ----------------
$vulkan = Join-Path $Destino 'vulkan'
if ($Gpu -ne 'directml') {
  Write-Host '   placa de vídeo: Whisper na GPU só para AMD/Intel por enquanto (fica na CPU)'
  return
}
if (Test-Path (Join-Path $vulkan 'whisper-cli.exe')) { Write-Host '   versão GPU (Vulkan) já instalada'; return }

$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$vs = $null
if (Test-Path $vswhere) {
  $vs = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
}
$sdk = $env:VULKAN_SDK
if (-not $sdk) { $sdk = [Environment]::GetEnvironmentVariable('VULKAN_SDK', 'Machine') }
if (-not $vs -or -not $sdk -or -not (Test-Path $sdk)) {
  Write-Host '   Whisper na GPU: falta o compilador C++ ou o Vulkan SDK; fica na CPU (funciona, só é mais lento).' -ForegroundColor Yellow
  Write-Host '   Para ativar: instale "Visual Studio Build Tools" (C++) e o Vulkan SDK e rode este script de novo.' -ForegroundColor Yellow
  return
}

$ferramentas = Join-Path $vs 'Common7\IDE\CommonExtensions\Microsoft\CMake'
$cmake = Join-Path $ferramentas 'CMake\bin\cmake.exe'
$ninja = Join-Path $ferramentas 'Ninja'
if (-not (Test-Path $cmake) -or -not (Test-Path (Join-Path $ninja 'ninja.exe'))) {
  Write-Host '   Whisper na GPU: o Visual Studio não tem CMake/Ninja (componente "C++ CMake tools"); fica na CPU.' -ForegroundColor Yellow
  return
}

$fonte = Join-Path (Split-Path $Destino -Parent) 'whisper-src'
$rel = ReleaseComZip
Write-Host "   compilando o whisper.cpp $($rel.tag) com Vulkan (alguns minutos)..."
if (Test-Path $fonte) { Remove-Item $fonte -Recurse -Force }
# o git escreve avisos no stderr; no PowerShell 5.1 isso viraria erro com 'Stop'
$antes = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
try {
  & git -c advice.detachedHead=false clone -q --depth 1 --branch $rel.tag 'https://github.com/ggml-org/whisper.cpp' $fonte 2>&1 | Out-Null
  $ok = $LASTEXITCODE -eq 0
} finally { $ErrorActionPreference = $antes }
if (-not $ok) {
  Write-Host '   Whisper na GPU: não consegui baixar o código do whisper.cpp; fica na CPU.' -ForegroundColor Yellow
  return
}

$bat = Join-Path $env:TEMP ('dolloke-whisper-build-' + [guid]::NewGuid().ToString('N') + '.bat')
$vcvars = Join-Path $vs 'VC\Auxiliary\Build\vcvars64.bat'
@"
@echo off
call "$vcvars" >nul || exit /b 1
set "PATH=$ninja;$(Split-Path $cmake -Parent);%PATH%"
cd /d "$fonte"
cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DGGML_VULKAN=ON -DWHISPER_BUILD_TESTS=OFF -DWHISPER_SDL2=OFF >build.log 2>&1 || exit /b 1
cmake --build build --target whisper-cli -j %NUMBER_OF_PROCESSORS% >>build.log 2>&1 || exit /b 1
"@ | Set-Content -Encoding ascii $bat
$antes = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
try {
  & cmd.exe /c $bat 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) {
    Write-Host "   Whisper na GPU: a compilação falhou (log em $fonte\build.log); fica na CPU." -ForegroundColor Yellow
    return
  }
} finally {
  $ErrorActionPreference = $antes
  Remove-Item $bat -Force -ErrorAction SilentlyContinue
}

$bin = Join-Path $fonte 'build\bin'
New-Item -ItemType Directory -Force $vulkan | Out-Null
Copy-Item (Join-Path $bin '*.dll'), (Join-Path $bin 'whisper-cli.exe') $vulkan -Force

# confere se a placa responde (sem isso o motor cai para a CPU sozinho, mas é bom avisar)
$antes = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
$teste = & (Join-Path $vulkan 'whisper-cli.exe') --help 2>&1 | Out-String
$ErrorActionPreference = $antes
if ($teste -match 'usage') { Write-Host '   Whisper na GPU (Vulkan) instalado' -ForegroundColor Green }
else { Write-Host '   Whisper na GPU instalado, mas não respondeu ao teste; o motor usa a CPU se der erro.' -ForegroundColor Yellow }
