#!/usr/bin/env bash
# Instala las skills de marca de SeñaPlay fuera de este repo.
#
#   scripts/instalarSkillsMarca.sh personal      copia las skills a ~/.claude/skills/ (todos tus proyectos de Claude Code)
#   scripts/instalarSkillsMarca.sh zip [destino] crea un .zip por skill para subirlas en claude.ai
#
# Si docs/marca/logos/ tiene los SVG oficiales, se copian dentro de cada skill
# instalada para que funcione en cualquier parte. Si no, las skills los pedirán
# la primera vez que diseñen una pieza.
set -euo pipefail

SKILLS=(senaplay-instagram-diseno senaplay-bocetos-design)
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOGOS_REPO="$REPO/docs/marca/logos"

uso() {
  echo "uso: $0 personal | zip [destino]" >&2
  exit 2
}

# Copia la skill $1 a la carpeta $2 sin exportaciones ni archivos del sistema, con los logos del repo si existen.
copiar() {
  local origen="$REPO/.claude/skills/$1" destino="$2"
  rm -rf "${destino:?}"
  mkdir -p "$destino"
  (cd "$origen" && find . -type f ! -path '*/salida/*' ! -name '.DS_Store') | while read -r archivo; do
    mkdir -p "$destino/$(dirname "$archivo")"
    cp "$origen/$archivo" "$destino/$archivo"
  done
  mkdir -p "$destino/logos"
  local copiados=0
  for logo in "$LOGOS_REPO"/senaplay_*.svg; do
    [ -f "$logo" ] || continue
    cp "$logo" "$destino/logos/"
    copiados=$((copiados + 1))
  done
  if [ "$copiados" -eq 0 ]; then
    echo "  aviso: no hay logos SVG en docs/marca/logos/; $1 los pedirá al diseñar" >&2
  fi
}

case "${1:-}" in
  personal)
    for skill in "${SKILLS[@]}"; do
      copiar "$skill" "$HOME/.claude/skills/$skill"
      echo "Instalada: ~/.claude/skills/$skill"
    done
    ;;
  zip)
    destino="$(cd "${2:-.}" && pwd)"
    temporal="$(mktemp -d)"
    trap 'rm -rf "${temporal:?}"' EXIT
    for skill in "${SKILLS[@]}"; do
      copiar "$skill" "$temporal/$skill"
      rm -f "${destino:?}/${skill:?}.zip"
      if command -v zip >/dev/null 2>&1; then
        (cd "$temporal" && zip -qr "$destino/$skill.zip" "$skill")
      else
        (cd "$temporal" && python3 -m zipfile -c "$destino/$skill.zip" "$skill")
      fi
      echo "Paquete para claude.ai: $destino/$skill.zip"
    done
    ;;
  *)
    uso
    ;;
esac
