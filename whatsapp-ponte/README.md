# Ponte do WhatsApp por QR Code

Programa que mantém a conexão do WhatsApp (como o WhatsApp Web) de cada conta do CRM
e repassa cada mensagem nova de cliente para o webhook da conta no CRM
(`/api/webhooks/whatsapp?token=…`), onde ela vira lead no funil e gera a notificação.

Ele precisa ficar ligado o tempo todo, por isso roda fora da Vercel.

## Como funciona

- Cada conta do CRM tem uma sessão, identificada pelo id do usuário.
- O CRM chama a ponte (`POST/GET/DELETE /sessoes/<id>`) sempre com o cabeçalho `x-ponte-chave`.
- Sem `PUBLIC_URL`, a ponte abre um túnel gratuito da Cloudflare (`cloudflared`) e avisa
  o endereço ao CRM em `/api/webhooks/whatsapp-ponte` a cada 5 minutos.
- Só repassa mensagens recebidas de pessoas (sem grupos, status, canais e mensagens enviadas por você).
- As sessões ficam em `dados/sessoes/<id>` e são reabertas quando a ponte liga.

## No Mac (fase atual)

```bash
brew install cloudflared
bash whatsapp-ponte/instalar-no-mac.sh
```

Instala em `~/Library/Application Support/CRM WhatsApp Ponte` e liga sozinha com o Mac.
A chave fica em `ponte.env` nessa pasta; a mesma chave vai na variável `PONTE_CHAVE` da Vercel.

## Num VPS (quando houver clientes usando)

Copie esta pasta, rode `npm ci --omit=dev`, crie `ponte.env` (veja `ponte.env.exemplo`)
com `PUBLIC_URL=https://ponte.seudominio` e mantenha `node index.mjs` ligado (systemd ou pm2).
No CRM, defina `PONTE_URL` com o mesmo endereço, ou inclua o domínio em `PONTE_HOSTS`.
Copie também a pasta `dados/` para não precisar escanear de novo.

## Variáveis do CRM (Vercel)

- `PONTE_CHAVE`: a mesma chave da ponte (obrigatória para a opção aparecer).
- `PONTE_URL`: endereço fixo da ponte (opcional; sem ela, vale o último endereço avisado pela ponte).
- `PONTE_HOSTS`: domínios fixos aceitos no aviso de endereço (opcional).

Antes de usar, rode `colar-no-supabase-whatsapp-qr.sql` no Supabase (tabela `whatsapp_ponte`).

## Teste

```bash
cd whatsapp-ponte && npm ci && node teste.mjs
```
