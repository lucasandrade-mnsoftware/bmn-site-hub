#!/usr/bin/env bash
# Sobe a tela virtual, o VNC (com senha), o noVNC e o servidor do Playwright.
set -euo pipefail
: "${TELA_SENHA:?Defina TELA_SENHA (senha do VNC).}"
# Container reiniciado guarda a trava do Xvfb anterior e ele não sobe ("already active").
rm -f /tmp/.X99-lock /tmp/.X11-unix/X99
Xvfb :99 -screen 0 1366x768x24 -nolisten tcp &
export DISPLAY=:99
mkdir -p ~/.vnc
x11vnc -storepasswd "$TELA_SENHA" ~/.vnc/senha >/dev/null
x11vnc -display :99 -rfbauth ~/.vnc/senha -forever -shared -rfbport 5900 -localhost -quiet &
websockify --web /usr/share/novnc 6080 localhost:5900 &
exec npx playwright run-server --port 3000 --host 0.0.0.0
