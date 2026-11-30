#!/usr/bin/env bash
# Instala la skill senaplay-instagram-diseno fuera del repo de SeñaPlay.
#
#   instalar.sh personal      copia la skill a ~/.claude/skills/ (todos tus proyectos de Claude Code)
#   instalar.sh zip [destino] crea senaplay-instagram-diseno.zip para subirla en claude.ai
#
# Si el repo ya tiene los logos oficiales en docs/marca/logos/, se copian dentro
# de la skill instalada para que funcione en cualquier parte. Si no, la skill
# los pedirá la primera vez que diseñe una pieza.
set -euo pipefail

NOMBRE="senaplay-instagram-diseno"
SKILL="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO="$(cd "$SKILL/../../.." && pwd)"
LOGOS_REPO="$REPO/docs/marca/logos"

uso() {
  echo "uso: $0 personal | zip [destino]" >&2
  exit 2
}

# Copia la skill a $1 sin exportaciones ni archivos del sistema, más los logos del repo si existen.
copiar() {
  local destino="$1"
  rm -rf "$destino"
  mkdir -p "$destino"
  (cd "$SKILL" && find . -type f ! -path '*/salida/*' ! -name '.DS_Store' -print0 | xargs -0 -I{} cp --parents {} "$destino" 2>/dev/null) ||
    (cd "$SKILL" && find . -type f ! -path '*/salida/*' ! -name '.DS_Store' | while read -r f; do mkdir -p "$destino/$(dirname "$f")" && cp "$f" "$destino/$f"; done)
  local copiados=0
  for logo in "$LOGOS_REPO"/senaplay_*.svg; do
    [ -f "$logo" ] || continue
    cp "$logo" "$destino/logos/"
    copiados=$((copiados + 1))
  done
  if [ "$copiados" -eq 0 ]; then
    echo "Aviso: no hay logos SVG en $LOGOS_REPO; la skill los pedirá al diseñar." >&2
  else
    echo "Logos incluidos: $copiados"
  fi
}

case "${1:-}" in
  personal)
    destino="$HOME/.claude/skills/$NOMBRE"
    copiar "$destino"
    echo "Instalada en $destino"
    ;;
  zip)
    salida="$(cd "${2:-.}" && pwd)/$NOMBRE.zip"
    temporal="$(mktemp -d)"
    trap 'rm -rf "$temporal"' EXIT
    copiar "$temporal/$NOMBRE"
    rm -f "$salida"
    if command -v zip >/dev/null 2>&1; then
      (cd "$temporal" && zip -qr "$salida" "$NOMBRE")
    else
      (cd "$temporal" && python3 -m zipfile -c "$salida" "$NOMBRE")
    fi
    echo "Paquete para claude.ai: $salida"
    ;;
  *)
    uso
    ;;
esac
