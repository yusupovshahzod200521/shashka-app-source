# Shashka — rus shashkasi (8×8) Telegram Mini App

Telegram ichida ochiladigan, botga qarshi o‘ynaladigan rus shashkasi. Interfeys to‘liq
o‘zbek tilida, sof HTML + CSS + JavaScript (build talab qilmaydi) va GitHub Pages’ga
tayyor. Telegramning kunduzgi/tungi mavzusiga avtomatik moslashadi.

## Imkoniyatlar

- To‘liq rus shashkasi qoidalari: **majburiy urish**, **zanjirli urish**, **orqaga urish**,
  **damka** (istalgan masofaga yurish va uzoqdan urish), **promotsiya** (urish paytida ham).
- G‘alaba / mag‘lubiyat / durangni to‘g‘ri aniqlash. Durang turlari: bir xil pozitsiya
  3 marta takrorlanishi; 30 ply (har tomonga 15 tadan) faqat damkalar urishsiz yurishi;
  3+ damka yolg‘iz damkani 15 yurishda ura olmasligi; 1 damka qarshi 1 damka.
- Uch xil bot darajasi (AI alohida Web Worker’da hisoblaydi, telefonda qotib qolmaydi):
  - **Oddiy** — sodda, tasodifiyroq yurishlar;
  - **Normal** — Minimax (Alpha-Beta’siz), 3–4 chuqurlik, vaqt chegarasi 1,5 s;
  - **Qiyin** — Alpha-Beta + iterativ chuqurlashuv, 6+ chuqurlik, vaqt chegarasi 1,2 s.
- Mobil UX: 100% mos, katta kataklar, ruxsat etilgan yurishlar nuqta/ramka bilan,
  oq/qora/tasodifiy rang, undo, qayta boshlash, hisoblagich, animatsiya, ovoz (o‘chirib-yoqiladi).
- Bir katakka bir nechta urish varianti tugasa — tanlash oynasi.

## Fayllar

| Fayl | Vazifasi |
| --- | --- |
| `index.html`, `style.css`, `game.js`, `core.js`, `ai-worker.js` | Frontend (GitHub Pages’ga shular yuklanadi) |
| `bot.py` | Telegram bot (faqat Python standart kutubxonasi, long polling) |
| `appconfig.py` | `.env` o‘qish, token/HTTPS validatsiyasi |
| `web_server.py` | Xavfsiz lokal HTTP server — **faqat** 5 ta frontend faylini beradi |
| `service.py`, `service.sh` | Supervisor: server + cloudflared tunnel + bot, PID/flock himoyasi, wake-lock |
| `bin/cloudflared` | HTTPS tunnel binari (loyiha ichida, Termux paketidan) |
| `.env` | `BOT_TOKEN`, `MINI_APP_URL`, `TUNNEL_MODE`, `PORT` (git’ga tushmaydi) |
| `tests/game.test.js` | O‘yin yadrosi testlari (21 ta) |
| `tests/test_backend.py` | Bot, konfiguratsiya va server xavfsizligi testlari (24 ta) |

## `4` buyrug‘i

Termux’da yangi sessiya oching va shunchaki yozing:

```bash
4
```

Bu `~/shashka_app/service.sh start` ni ishga tushiradi:

- lokal HTTP server: `http://127.0.0.1:8787`;
- `cloudflared` orqali HTTPS tunnel (yoki `.env` dagi `MINI_APP_URL`);
- Telegram bot;
- `termux-wake-lock` (qurilma uxlab qolmasligi uchun);
- bitta nusxadan ortiq ishlamasligi `flock` bilan kafolatlanadi.

Boshqa buyruqlar:

```bash
4 status     # holat, Mini App URL, bot holati
4 url        # faqat joriy HTTPS havolani chiqaradi
4 logs       # service.log ni jonli kuzatish (chiqish: Ctrl+C)
4 restart    # to‘liq qayta ishga tushirish (.env o‘zgarsa ham)
4 stop       # xizmatni to‘xtatish
```

> Xizmat internet uzilsa tunnel va botni avtomatik qayta ulaydi. `.env` dagi `BOT_TOKEN`
> o‘zgarsa yoki `MINI_APP_URL` / `TUNNEL_MODE` yangilansa, supervisor buni o‘zi sezadi
> (bot qayta ishga tushadi, tunnel kerak bo‘lsa qayta ochiladi). `PORT` o‘zgarsa `4 restart` kerak.

Loglar `~/shashka_app/logs/` (`service.log`, `bot.log`), ish vaqti fayllari
`~/shashka_app/.runtime/` ichida.

## `.env` sozlamalari

```ini
BOT_TOKEN=1234567890:AA...            # @BotFather bergan token (kodda saqlanmaydi)
MINI_APP_URL=                         # doimiy HTTPS havola (GitHub Pages); bo‘sh bo‘lsa — cloudflared
TUNNEL_MODE=auto                      # auto | cloudflared | off
PORT=8787
```

- `TUNNEL_MODE=auto` — `MINI_APP_URL` to‘g‘ri HTTPS bo‘lsa uni ishlatadi, aks holda cloudflared tunnel ochadi.
- `TUNNEL_MODE=cloudflared` — har doim vaqtinchalik `https://*.trycloudflare.com` tunnel.
- `TUNNEL_MODE=off` — tunnel yo‘q, faqat `.env` dagi `MINI_APP_URL`.

Tokenni almashtirish: `nano ~/shashka_app/.env` → `BOT_TOKEN=` qatorini tahrirlash → `4 restart`
(yoki kutish — supervisor o‘zi qayta ishga tushiradi).

## Telegram bot

- `/start` (yoki `/play`, `/app`) — “♟ Shashka o‘ynash” tugmasini `WebAppInfo` bilan yuboradi.
  Shaxsiy chatda `web_app` inline tugmasi, guruhda oddiy `url` tugmasi ishlatiladi.
- `/help` — qisqacha qoidalar va tugma.
- `getMe` dan keyin bot buyruqlar menyusi va chat menyu tugmasi (`setChatMenuButton`) ni sozlaydi.
- Internet uzilsa yoki Telegram 429/5xx qaytarsa — eksponensial kutish bilan qayta ulanadi.
  Token noto‘g‘ri bo‘lsa, bot jarayoni sababni logga yozadi va supervisor uni cheklangan
  interval bilan qayta urinadi.

## Testlar

```bash
cd ~/shashka_app

# O‘yin yadrosi (bun yoki node mavjud bo‘lsa):
bun tests/game.test.js

# Backend (bot, .env, xavfsiz server):
python3 -m unittest discover -s tests -p 'test_*.py' -v
```

Kutilgan natija: `21 ta test o'tdi` va `Ran 24 tests ... OK`.

Qo‘lda tekshirish:

```bash
4 status
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8787/          # 200
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8787/.env       # 404 (maxfiy fayl berilmaydi)
curl -sS "$(4 url)/" | head -n 5                                            # HTTPS orqali HTML
```

## GitHub Pages bo‘yicha qisqacha ko‘rsatma

1. GitHub’da yangi repozitoriy oching (masalan, `shashka_app`).
2. Faqat frontend fayllarini yuklang: `index.html`, `style.css`, `core.js`, `game.js`,
   `ai-worker.js` (`.env`, `bot.py`, `tests/`, `logs/`, `.runtime/`, `bin/` yuklanmasin —
   ular `.gitignore` da).
3. Repozitoriy **Settings → Pages** bo‘limida `main` branch, `/ (root)` ni tanlang.
   Havola: `https://<foydalanuvchi>.github.io/shashka_app/`.
4. Shu havolani `~/shashka_app/.env` dagi `MINI_APP_URL=` ga yozing va `4 restart` qiling.
   Endi bot doimiy GitHub Pages havolasini ishlatadi (cloudflared shart emas).
5. BotFather’da ham `/setmenubutton` yoki `/newapp` orqali shu HTTPS havolani ko‘rsatishingiz mumkin.

> `trycloudflare.com` havolasi har safar xizmat qayta ishga tushganda o‘zgaradi va doimiy
> kafolat bermaydi. Doimiy o‘yin uchun GitHub Pages yoki o‘z HTTPS domeningizni ishlating.

## Xavfsizlik

- `BOT_TOKEN` faqat `.env` da (huquqlar `600`), kodda emas; `.env` `.gitignore` da.
- Lokal server oq ro‘yxat asosida ishlaydi: `/`, `/index.html`, `/style.css`, `/core.js`,
  `/game.js`, `/ai-worker.js`, `/healthz`. Boshqa har qanday yo‘l (`.env`, `bot.py`, loglar,
  `../` urinishlari) — `404`. Faqat `GET`/`HEAD` ruxsat etilgan, boshqa metodlar — `405`.
- Server faqat `127.0.0.1` ga bog‘lanadi; tashqariga chiqish faqat HTTPS tunnel orqali.
- Boshqa loyihalarga (`~/ig_bot`, `3` buyrug‘i va h.k.) xizmat tegmaydi; `stop` global
  `termux-wake-unlock` ni chaqirmaydi (kerak bo‘lsa `SHASHKA_WAKE_UNLOCK_ON_STOP=1` bilan ishga tushiring).

## Muammolarni bartaraf etish

| Belgi | Yechim |
| --- | --- |
| `4 status` da URL yo‘q, tunnel “qayta urinish” | Internetni tekshiring; `4 logs` da `cloudflared` xatolarini ko‘ring. `cloudflared` yo‘q bo‘lsa, loyiha uni o‘zi yuklab oladi. |
| Bot ishlamayapti, `token_state: invalid` | `.env` dagi `BOT_TOKEN` formatini tekshiring (`123456:ABC...`), so‘ng `4 restart`. |
| Port 8787 band | `.env` da `PORT=8788`, so‘ng `4 restart`. |
| Bot 409 xatosi | Boshqa joyda shu token bilan getUpdates ketayapti; ikkinchi nusxani to‘xtating. |
