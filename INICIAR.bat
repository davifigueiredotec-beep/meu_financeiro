@echo off
chcp 65001 >nul
title Meu Financeiro Web
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERRO] Node.js nao encontrado. Instale a versao LTS em https://nodejs.org e execute este arquivo de novo.
  pause
  exit /b 1
)
node scripts\check-node.mjs
if errorlevel 1 ( pause & exit /b 1 )

if not exist ".dev.vars" (
  if exist ".dev.vars.example" ( copy ".dev.vars.example" ".dev.vars" >nul & echo Arquivo .dev.vars criado. Abra-o e preencha DATABASE_URL. & pause )
)

if not exist "node_modules\vite" (
  echo Instalando dependencias pela primeira vez. Isso pode levar alguns minutos...
  call npm install
  if errorlevel 1 ( echo [ERRO] Falha ao instalar dependencias. Verifique sua internet. & pause & exit /b 1 )
)

echo.
echo Iniciando em http://localhost:5173  ^(feche esta janela para parar^)
echo.
call npm run dev
pause
