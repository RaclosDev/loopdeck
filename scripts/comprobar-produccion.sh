#!/usr/bin/env bash
# Comprueba que una instalación de LoopDeck responde. Falla solo si no lo consigue en todos los intentos:
# un despliegue o un servidor que se está despertando no cuentan como caída.
#
#   scripts/comprobar-produccion.sh https://loopdeck.raclos.es
#
# INTENTOS (5) y ESPERA en segundos entre ellos (30) se pueden cambiar desde el entorno.
set -euo pipefail

url="${1:?Falta la dirección, por ejemplo https://loopdeck.raclos.es}/api/version"
intentos="${INTENTOS:-5}"
espera="${ESPERA:-30}"

for ((i = 1; i <= intentos; i++)); do
  # 60 s por intento: el arranque en frío tarda más de 30.
  if respuesta=$(curl -sS --fail --max-time 60 "$url" 2>&1) && [[ "$respuesta" == *'"version":"'* ]]; then
    echo "Responde (intento $i): ${respuesta:0:200}"
    exit 0
  fi
  echo "Intento $i de $intentos sin éxito: ${respuesta:0:200}"
  if ((i < intentos)); then sleep "$espera"; fi
done
echo "::error::$url no responde tras $intentos intentos"
exit 1
