#!/bin/bash
# TREMPE — lanceur macOS. Double-clic dans le Finder.
# La première fois, macOS peut le bloquer : clic droit (ou Ctrl+clic) > Ouvrir > Ouvrir.
DOSSIER="$(cd "$(dirname "$0")" && pwd)"
PORT=8772
URL="http://localhost:$PORT/"

clear
echo ""
echo "  TREMPE"
echo "  $URL   (laisser cette fenêtre ouverte pendant le jeu, Ctrl+C pour arrêter)"
echo "  Navigateur conseillé : Chrome récent (WebGPU), ou Safari 26."
echo ""

# le navigateur s'ouvre dès que le serveur répond
( for i in $(seq 1 40); do
    if curl -s -o /dev/null "$URL"; then open "$URL"; exit 0; fi
    sleep 0.25
  done ) &

if command -v perl >/dev/null 2>&1; then
  exec perl "$DOSSIER/serveur-mac.pl" "$PORT" "$DOSSIER/jeu"
fi
# repli si Perl manque : Python 3 (s'il est installé) puis Ruby
cd "$DOSSIER/jeu" || exit 1
if xcode-select -p >/dev/null 2>&1 && command -v python3 >/dev/null 2>&1; then
  exec python3 -m http.server "$PORT" --bind 127.0.0.1
fi
if command -v ruby >/dev/null 2>&1; then
  exec ruby -run -e httpd . -p "$PORT" -b 127.0.0.1
fi
echo "Aucun serveur disponible (Perl, Python 3 ou Ruby). Installe Python 3 depuis python.org puis relance."
read -r -p "Entrée pour quitter"
