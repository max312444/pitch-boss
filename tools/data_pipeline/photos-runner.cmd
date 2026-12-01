@echo off
rem Start player-photo collection for all seasons in the background (no Claude needed; resumes where it stopped).
rem Log: data\_pipeline\photos-runner.log   Progress: data\_pipeline\photos-progress.json
cd /d "%~dp0..\.."
powershell -NoProfile -WindowStyle Hidden -Command "Start-Process -FilePath node -ArgumentList 'tools\data_pipeline\photos-runner.js' -WorkingDirectory '%cd%' -WindowStyle Hidden"
echo Photo collection started in background. Log: data\_pipeline\photos-runner.log
