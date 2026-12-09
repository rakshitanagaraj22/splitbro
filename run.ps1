$ErrorActionPreference = "Stop"
$jdkBin = "C:\Program Files\Microsoft\jdk-21.0.13.103-hotspot\bin"
New-Item -ItemType Directory -Force -Path out | Out-Null
$files = Get-ChildItem -Path src -Filter *.java -Recurse | ForEach-Object { $_.FullName }
& "$jdkBin\javac.exe" -d out $files
Write-Host "Starting SplitBro on http://127.0.0.1:8080/" -ForegroundColor Green
& "$jdkBin\java.exe" -cp out splitbro.Main 8080
