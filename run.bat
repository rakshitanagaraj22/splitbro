@echo off
setlocal
set JAVAC="C:\Program Files\Microsoft\jdk-21.0.13.103-hotspot\bin\javac.exe"
set JAVA="C:\Program Files\Microsoft\jdk-21.0.13.103-hotspot\bin\java.exe"
if not exist out mkdir out
dir /s /b src\*.java > sources.txt
%JAVAC% -d out @sources.txt
del sources.txt
if errorlevel 1 exit /b 1
echo Starting SplitBro on http://127.0.0.1:8080/
%JAVA% -cp out splitbro.Main 8080
