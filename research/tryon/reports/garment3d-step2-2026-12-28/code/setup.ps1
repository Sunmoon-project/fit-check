# fitcheck-3d setup. Everything stays in ~\fitcheck-3d. Safe to re-run.
$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'
(Get-Process -Id $PID).PriorityClass='Idle'
$R="$env:USERPROFILE\fitcheck-3d"; $V='5.2.6'
foreach($d in 'dl','tmp','cache','logs','out','code'){New-Item -ItemType Directory -Force "$R\$d"|Out-Null}
$env:TEMP="$R\tmp";$env:TMP="$R\tmp";$env:PIP_CACHE_DIR="$R\cache\pip";$env:PIP_DISABLE_PIP_VERSION_CHECK='1'
function Say($m){"$(Get-Date -f s) $m"|Out-File "$R\logs\setup.log" -Append -Encoding utf8}
try{
 $z="$R\dl\blender-$V-windows-x64.zip"; $u="https://download.blender.org/release/Blender5.2"
 if(-not(Test-Path "$R\blender\blender.exe")){
  Say 'download blender'; curl.exe -sSLf -C - -o $z "$u/blender-$V-windows-x64.zip"; if($LASTEXITCODE){throw 'dl fail'}
  curl.exe -sSLf -o "$R\dl\blender.sha256" "$u/blender-$V.sha256"
  $want=((Get-Content "$R\dl\blender.sha256"|?{$_ -match 'windows-x64.zip'}) -split '\s+')[0]; $h=(Get-FileHash $z -Algorithm SHA256).Hash.ToLower()
  if($h -ne $want){throw "sha mismatch $h $want"}; Say "blender sha256 ok $h"
  tar.exe -xf $z -C "$R\dl"; Move-Item "$R\dl\blender-$V-windows-x64" "$R\blender"; Say 'blender extracted'
 }
 $py=(Get-ChildItem "$R\blender" -Recurse -Filter python.exe|select -first 1).FullName; Say "python $py"
 if(-not(Test-Path "$R\venv\Scripts\python.exe")){& $py -m venv "$R\venv"; if($LASTEXITCODE){throw 'venv fail'}}
 $vp="$R\venv\Scripts\python.exe"
 & $vp -m pip install --only-binary=:all: anny==0.6.2 scipy *> "$R\logs\pip.log"; if($LASTEXITCODE){throw 'pip fail'}
 & $vp -m pip freeze | Out-File "$R\logs\freeze.txt" -Encoding utf8
 Say 'SETUP DONE'
}catch{Say "SETUP FAIL $_"}
