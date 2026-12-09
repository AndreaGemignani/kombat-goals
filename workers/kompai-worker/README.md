# Kompai Cloudflare Worker (24/7 Gratuito — Webhook + Cron 1 Minuto)

Questo micro-worker gestisce il bot Telegram **Kompai** 24 ore su 24 a costo zero (piano gratuito Cloudflare Workers: 100.000 richieste/giorno, zero sleep), condividendo direttamente lo stesso database **Neon PostgreSQL** di Kombat Goals.

## Deploy rapido (5 passi)

```bash
cd workers/kompai-worker
npm install
npx wrangler login
```

Configura i 2 segreti (vengono cifrati su Cloudflare, mai salvati su GitHub):

```bash
npx wrangler secret put DATABASE_URL
npx wrangler secret put KOMPAI_TELEGRAM_BOT_TOKEN
```

Opzionale (per chiamare `/setup` con una parola comoda):

```bash
npx wrangler secret put KOMPAI_SETUP_SECRET
```

Esegui il deploy:

```bash
npx wrangler deploy
```

## Cutover del Webhook di Kompai (da fare DOPO la migrazione dei dati su `sensei`)

1. Verifica prima dove punta oggi il webhook di Kompai:
   `https://api.telegram.org/bot<KOMPAI_TOKEN>/getWebhookInfo`
2. Registra il nuovo webhook verso il Worker chiamando `POST https://<tuo-worker>.workers.dev/setup` con header `X-Setup-Secret: <KOMPAI_SETUP_SECRET>`.
3. Disattiva il vecchio cron `task-reminders` su Supabase (o spegni il vecchio servizio) per evitare promemoria duplicati.
