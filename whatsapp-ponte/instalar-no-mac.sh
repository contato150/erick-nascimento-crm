#!/bin/bash
# Instala a ponte do WhatsApp por QR Code neste Mac e deixa ela ligando sozinha.
# Uso: bash whatsapp-ponte/instalar-no-mac.sh
# Rodar de novo atualiza o programa e mantém a chave e as conexões.
set -euo pipefail

ORIGEM="$(cd "$(dirname "$0")" && pwd)"
DESTINO="$HOME/Library/Application Support/CRM WhatsApp Ponte"
ROTULO="br.com.ericknascimento.whatsapp-ponte"
PLIST="$HOME/Library/LaunchAgents/$ROTULO.plist"
NODE="$(command -v node)"
CLOUDFLARED="$(command -v cloudflared || true)"

[ -n "$CLOUDFLARED" ] || { echo "Instale o cloudflared antes: brew install cloudflared"; exit 1; }

mkdir -p "$DESTINO"
cp "$ORIGEM/index.mjs" "$ORIGEM/package.json" "$ORIGEM/package-lock.json" "$DESTINO/"
(cd "$DESTINO" && npm ci --omit=dev --no-audit --no-fund --silent)

if [ ! -f "$DESTINO/ponte.env" ]; then
  umask 077
  {
    echo "PONTE_CHAVE=$(openssl rand -hex 32)"
    echo "CRM_URL=${CRM_URL:-https://crm.ericknascimento.com.br}"
    echo "PORT=3917"
    echo "PUBLIC_URL="
  } > "$DESTINO/ponte.env"
  echo "Chave nova criada em: $DESTINO/ponte.env (copie PONTE_CHAVE para a Vercel)."
fi
chmod 600 "$DESTINO/ponte.env"

mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$ROTULO</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/caffeinate</string><string>-s</string>
    <string>$NODE</string><string>$DESTINO/index.mjs</string>
  </array>
  <key>WorkingDirectory</key><string>$DESTINO</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>CLOUDFLARED_BIN</key><string>$CLOUDFLARED</string>
    <key>PATH</key><string>/usr/bin:/bin:/usr/sbin:/sbin:$(dirname "$NODE")</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>15</integer>
  <key>StandardOutPath</key><string>$DESTINO/ponte.log</string>
  <key>StandardErrorPath</key><string>$DESTINO/ponte.log</string>
</dict>
</plist>
PLIST

launchctl bootout "gui/$(id -u)/$ROTULO" 2>/dev/null || true
# O macOS leva um instante para soltar o serviço antigo.
for tentativa in 1 2 3 4 5; do
  launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null && break
  sleep 2
done
launchctl list | grep -q "$ROTULO" || { echo "Não foi possível ligar a ponte."; exit 1; }
echo "Ponte ligada. Registro em: $DESTINO/ponte.log"
