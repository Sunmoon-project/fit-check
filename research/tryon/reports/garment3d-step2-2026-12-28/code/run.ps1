# Runs jobs one at a time at Idle priority. A job whose "done" file exists is skipped, so it can simply be started again.
# jobs file: one per line   name|donefile|exe(blender/python)|arguments     ({R} = fitcheck-3d folder)
param([string]$Jobs)
$ErrorActionPreference='Continue'; $R="$env:USERPROFILE\fitcheck-3d"; Set-Location $R; (Get-Process -Id $PID).PriorityClass='Idle'
$env:ANNY_CACHE_DIR="$R\cache\anny"; $env:TEMP="$R\tmp"; $env:TMP="$R\tmp"; $env:BLENDER_USER_RESOURCES="$R\cache\blender"; $env:OMP_NUM_THREADS='7'; $env:WARP_CACHE_PATH="$R\cache\warp"
$lock=[IO.File]::Open("$R\logs\run.lock",'OpenOrCreate','ReadWrite','None')   # only one runner at a time
function Free{(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB}
function Log($m){"$(Get-Date -f s) $m"|Out-File "$R\logs\run.log" -Append -Encoding utf8}
# a result is reused only if the command, its script and its input files are unchanged (kept in <done>.key)
function Inputs($arg,$done){ foreach($w in $arg.Split(' ')){ $w=$w -replace '^truth=',''; if($w -match '\.(py|npz)$'){ $f=if($w -match '^[A-Za-z]:'){$w}else{"$R\$w"}; if($f -ne $done -and (Test-Path $f)){$f} } } }
function Key($exe,$arg,$done){ $t=@($exe,$arg)+@(Inputs $arg $done | %{(Get-FileHash $_ -Algorithm SHA256).Hash})
 [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($t -join '|'))) }
foreach($l in Get-Content $Jobs){
 if(-not $l.Trim()){continue}; $n,$done,$exe,$arg=$l.Split('|'); $done=$done.Replace('{R}',$R); $arg=$arg.Replace('{R}',$R)
 $key=Key $exe $arg $done
 if(Test-Path $done){ if((Test-Path "$done.key") -and (Get-Content "$done.key") -eq $key){Log "SKIP $n"; continue}; Log "REDO $n (settings, code or input changed, or no key)"; Remove-Item -LiteralPath $done }
 while((Free) -lt 5){Log "WAIT $n free ram under 5GB"; Start-Sleep 30}
 $x=if($exe -eq 'blender'){"$R\blender\blender.exe"}else{"$R\venv\Scripts\python.exe"}
 $t=Get-Date; $p=Start-Process $x -ArgumentList $arg -PassThru -WindowStyle Hidden -RedirectStandardOutput "$R\logs\$n.log" -RedirectStandardError "$R\logs\$n.err"
 $null=$p.Handle; try{$p.PriorityClass='Idle'}catch{}; $peak=[double]0; $minf=[double]99; $why='ok'; $i=0
 while(-not $p.HasExited){ Start-Sleep -Milliseconds 500; $p.Refresh(); try{$peak=[Math]::Max($peak,$p.PeakWorkingSet64/1GB)}catch{}
  if($i++ % 4 -eq 0){ $f=Free; $minf=[Math]::Min($minf,$f); if($f -lt 3){$why='KILLED_LOWRAM'; $p.Kill(); break} } }
 $p.WaitForExit(); Log ("{0} {1} exit={2} sec={3:n1} cpu_s={4:n0} peakRAM={5:n2}GB minFree={6:n1}GB done={7}" -f $(if($why -like "ok*" -and $p.ExitCode){"FAILED"}else{$why}),$n,$p.ExitCode,((Get-Date)-$t).TotalSeconds,$p.TotalProcessorTime.TotalSeconds,$peak,$minf,(Test-Path $done))
 if($why -like 'ok*' -and $p.ExitCode -eq 0 -and (Test-Path $done)){$key|Out-File "$done.key" -Encoding ascii}
 if($why -eq 'KILLED_LOWRAM'){break}
}
Log 'ALL JOBS FINISHED'; $lock.Close()
