@echo off
setlocal
cd /d "%~dp0"
echo Travel Journal  http://127.0.0.1:18743/
echo Keep this window open. Press Ctrl+C to stop.
where node.exe >nul 2>nul
if not errorlevel 1 (
 node.exe server.cjs
) else (
 powershell.exe -NoProfile -Command "$r=(Get-AppxPackage -Name OpenAI.CodexPrimaryRuntime* | Sort-Object Version -Descending | Select-Object -First 1).InstallLocation; if(!$r){throw 'Please install Node.js 24 or later'}; & (Join-Path $r 'dependencies\node\bin\node.exe') server.cjs"
)
pause
