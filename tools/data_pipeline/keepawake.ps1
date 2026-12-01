# 사진 수집 (photos · photos-runner) 이 도는 동안만 절전 막기. 다 끝나면 스스로 끝남 (Windows 설정은 안 바꿈)
# photos-runner.js 가 띄운다. 이미 하나 돌고 있으면 바로 끝남
$me = $PID
$others = @(Get-CimInstance Win32_Process -Filter "name='powershell.exe'" | Where-Object { $_.CommandLine -match 'keepawake\.ps1' -and $_.ProcessId -ne $me })
if ($others.Count -gt 0) { exit 0 }
Add-Type -Namespace W -Name P -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
$ES = [uint32]'0x80000001'   # ES_CONTINUOUS | ES_SYSTEM_REQUIRED
Start-Sleep -Seconds 20
while ($true) {
  $n = @(Get-CimInstance Win32_Process -Filter "name='node.exe'" | Where-Object { $_.CommandLine -match 'data_pipeline' -and $_.CommandLine -match 'photos' }).Count
  if ($n -eq 0) { break }
  [W.P]::SetThreadExecutionState($ES) | Out-Null
  Start-Sleep -Seconds 60
}
[W.P]::SetThreadExecutionState([uint32]'0x80000000') | Out-Null
