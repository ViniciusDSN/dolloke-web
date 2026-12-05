@echo off
rem Inicia o Dolloke em modo de producao (o atalho da area de trabalho aponta para ca).
rem Fechar esta janela desliga o Dolloke.
cd /d "%~dp0"
title Dolloke
node scripts\iniciar.mjs
if errorlevel 1 pause
