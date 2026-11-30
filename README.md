# RemitWise: exchange rates, trends & remittance costs

**RemitWise** helps people who send or receive money across borders, especially across African corridors (USD/EUR/GBP → RWF, KES, UGX, NGN…), answer three practical questions:

1. **What is my money worth right now?** Live mid-market rates for 160+ currencies, plus a converter.
2. **Is now a good time to send?** 7-day to 1-year trend charts with low, high, average and % change.
3. **Which provider actually gives my family the most?** A remittance comparison that turns each provider's flat fee, % fee and hidden FX markup into *total cost* and *amount received*, and highlights the best option.

Hidden exchange-rate markups are one of the biggest costs in remittances. RemitWise makes them visible by comparing every quote with the real mid-market rate.

| Resource | Link or address |
| --- | --- |
| 🌐 **Live app (HAProxy load balancer)** | [Open RemitWise](http://100.90.110.55/) · Tailscale access required |
| 🎬 **Demo video (≤ 2 min)** | [Watch on YouTube](https://youtu.be/Rv9mXu1txxo) |
| 🖥️ **Web01** | [Direct backend](http://100.90.110.55:3000/) · Tailscale access required |
| 🖥️ **Web02** | `remitwise-web02:3000` · Internal Docker address |
| 🩺 **Load balancer health check** | [View health endpoint](http://100.90.110.55/api/health) · Refresh to see `web-01` and `web-02` alternate |

---

## Table of contents
- [Features](#features)
- [Architecture](#architecture)
- [APIs used & credits](#apis-used--credits)
- [Run locally](#run-locally)
- [API keys & security](#api-keys--security)
- [Deployment (Web01, Web02, Lb01)](#deployment-web01-web02-lb01)
- [Testing the load balancer](#testing-the-load-balancer)
- [Backend endpoints](#backend-endpoints)
- [Error handling](#error-handling)
- [Tests, CI & Docker](#tests-ci--docker)
- [Challenges & solutions](#challenges--solutions)
- [Project structure](#project-structure)

---

## Features

**Data interaction**
- 🔎 **Search** currencies by code or name, with the match highlighted (e.g. `shilling` finds KES, UGX and TZS)
- 🗂️ **Filter** by region (Africa, East Africa/EAC, Europe, Americas, Asia-Pacific, Middle East) and by **favourites**
- ↕️ **Sort** by code, name, region, rate, inverse cost or 24h change (click a header; click again to reverse)
- ⭐ **Favourites** saved in the browser
- 📈 **Click any row** to chart that pair and load it into the converter
- ⬇️ **Export CSV** of the current filtered and sorted view
- 🔁 **Change base currency** (USD, EUR, RWF…) and everything recalculates

**Remittance comparison**
- Add, edit or remove providers with flat fee, % fee and FX markup
- See total cost (in money and as % of the amount sent) and the amount the recipient gets; the best deal is highlighted
- The provider list is saved in the browser

**Reliability & performance (bonus tasks)**
- Server-side **caching** of API responses (1 h for latest rates, 24 h for currency names, 7 days for historical snapshots)
- **Automatic failover** to a second data source when the primary API is down or out of quota
- **Stale-while-error**: if every upstream is down, the last good data is served with a warning
- Timeouts and retries on upstream calls; per-IP **rate limiting**
- Security headers (Helmet + strict Content-Security-Policy), strict **input validation**, no `innerHTML` with data (**XSS-safe** rendering), and CSV formula-injection protection
- **Docker** image and a **GitHub Actions CI** pipeline
- Responsive layout, light/dark mode, keyboard-accessible controls

## Architecture

```
                         ┌──────────────────────┐
     Browser  ──HTTP──▶  │  Lb01  (HAProxy :80) │  round-robin + /api/health checks
                         └─────────┬────────────┘
                     ┌─────────────┴─────────────┐
                     ▼                           ▼
          ┌─────────────────────┐     ┌─────────────────────┐
          │ Web01  Nginx :80    │     │ Web02  Nginx :80    │
          │   └▶ Node/Express   │     │   └▶ Node/Express   │
          │      :3000 (systemd)│     │      :3000 (systemd)│
          └──────────┬──────────┘     └──────────┬──────────┘
                     └──────────┬────────────────┘
                                ▼
            ExchangeRate-API (key, server-side only)
            fawazahmed0 Currency API (history + fallback)
```

The browser only ever calls **our** backend (`/api/*`). The Express server calls the third-party APIs, so **the API key never reaches the browser**.

## APIs used & credits

| API | Used for | Docs |
|---|---|---|
| **ExchangeRate-API** by ExchangeRate-API.com | Latest rates (primary), currency names | https://www.exchangerate-api.com/docs/overview |
| **Free Currency Exchange Rates API** by [Fawaz Ahmed](https://github.com/fawazahmed0) | Daily historical snapshots for trends and 24h change; fallback for latest rates | https://github.com/fawazahmed0/exchange-api |

**Libraries:** [Express](https://expressjs.com/), [Helmet](https://helmetjs.github.io/), [express-rate-limit](https://github.com/express-rate-limit/express-rate-limit), [compression](https://github.com/expressjs/compression), [dotenv](https://github.com/motdotla/dotenv). The trend chart is a hand-written SVG component (no chart library).
**Infrastructure:** [Nginx](https://nginx.org/), [HAProxy](https://www.haproxy.org/), [Node.js](https://nodejs.org/).

> Rates are mid-market reference rates for information only. Providers set their own customer rates.

## Run locally

**Requirements:** Node.js 18.17+ (20 LTS recommended) and npm.

```bash
git clone https://github.com/shima250/remitwise.git
cd remitwise
npm install
cp .env.example .env           # then put your key in EXCHANGE_RATE_API_KEY
npm start                      # → http://127.0.0.1:3000
```

- `npm run dev` restarts automatically when you edit files
- `npm test` runs the test suite
- With no API key the app still works, using the fallback API only, and logs a warning.

## API keys & security

1. Get a free key at https://app.exchangerate-api.com/sign-up
2. Put it in `.env` as `EXCHANGE_RATE_API_KEY=...`

- `.env` is listed in **`.gitignore`** and is never committed; only `.env.example` (no secrets) is in the repo.
- On the servers `.env` is `chmod 600` and is read by systemd (`EnvironmentFile=`).
- The key is used only server-side; it never appears in frontend code or API responses.
- **For graders:** the API key is provided in the assignment submission comment, as the brief requires. The app has no login, so no other credentials are needed.

## Deployment (Web01, Web02, Lb01)

### 1. Web servers (repeat on Web01 and Web02)

SSH in (`ssh ubuntu@WEB01_IP`) and run either the **automated script** or the **manual steps**.

**Automated:**
```bash
git clone https://github.com/shima250/remitwise.git /tmp/remitwise
sudo REPO_URL=https://github.com/shima250/remitwise.git bash /tmp/remitwise/deploy/deploy.sh web-01
sudo nano /var/www/remitwise/.env        # paste EXCHANGE_RATE_API_KEY
sudo systemctl restart remitwise
```
(Use `web-02` on Web02.)

**Manual (what the script does):**
```bash
# a) Install Node.js 20 + Nginx
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs nginx git

# b) Get the code and install production dependencies
sudo git clone https://github.com/shima250/remitwise.git /var/www/remitwise
sudo chown -R ubuntu:ubuntu /var/www/remitwise
cd /var/www/remitwise && npm ci --omit=dev

# c) Configure secrets
cp .env.example .env && chmod 600 .env
nano .env   # EXCHANGE_RATE_API_KEY=..., SERVER_NAME=web-01, TRUST_PROXY=2

# d) Run as a service (auto-restart and start on boot)
sudo cp deploy/remitwise.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now remitwise

# e) Nginx reverse proxy :80 → :3000
sudo cp deploy/nginx-web.conf /etc/nginx/sites-available/remitwise
sudo ln -sf /etc/nginx/sites-available/remitwise /etc/nginx/sites-enabled/remitwise
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx

# f) Verify
curl http://127.0.0.1/api/health     # {"status":"ok","server":"web-01",...}
```

Why these choices:
- **Node binds to 127.0.0.1:3000.** It is reachable only through Nginx, not directly from the internet.
- **`TRUST_PROXY=2`** because each request passes through two proxies (HAProxy → Nginx). This lets Express see the real client IP for rate limiting.
- **`SERVER_NAME`** is returned in the `X-Served-By` header and shown in the UI badge, which proves which server answered.

### 2. Load balancer (Lb01)

```bash
ssh ubuntu@LB01_IP
sudo apt-get install -y haproxy
sudo cp /etc/haproxy/haproxy.cfg /etc/haproxy/haproxy.cfg.bak
sudo nano /etc/haproxy/haproxy.cfg   # paste deploy/haproxy.cfg; set WEB01_IP / WEB02_IP; change the stats password
sudo haproxy -c -f /etc/haproxy/haproxy.cfg   # validate
sudo systemctl restart haproxy && sudo systemctl enable haproxy
```

Key parts of [`deploy/haproxy.cfg`](deploy/haproxy.cfg):

| Setting | Purpose |
|---|---|
| `balance roundrobin` | Alternates requests between Web01 and Web02 |
| `option httpchk GET /api/health` + `check` | Pings each server every 5 s and removes it after 3 failures, re-adding it after 2 successes |
| `option forwardfor` | Passes the client IP on as `X-Forwarded-For` |
| `option redispatch`, `retries 2` | Retries a failed request on the other server |
| `http-response set-header X-LB-Backend %s` | Response header naming the backend HAProxy chose |
| `listen stats` on :8404 | Live dashboard of server health and traffic |

The app is **stateless** (caches are per server and user settings live in the browser), so no sticky sessions are needed: any server can answer any request.

### Updating a deployment
```bash
cd /var/www/remitwise && git pull && npm ci --omit=dev && sudo systemctl restart remitwise
```
Update one web server at a time. HAProxy sends traffic to the healthy one in the meantime, so users see no downtime.

## Testing the load balancer

```bash
# 1. Traffic alternates between servers
for i in $(seq 1 6); do curl -s -o /dev/null -D - http://LB01_IP/api/health | grep -i x-served-by; done
# X-Served-By: web-01
# X-Served-By: web-02
# X-Served-By: web-01 ...

# 2. Failover: stop one server and the site stays up
ssh ubuntu@WEB01_IP 'sudo systemctl stop remitwise'
for i in $(seq 1 4); do curl -s http://LB01_IP/api/health; echo; done   # all answered by web-02
ssh ubuntu@WEB01_IP 'sudo systemctl start remitwise'                   # web-01 rejoins after ~10 s
```

In the browser, the **`server: web-0X`** badge in the header changes as you refresh. HAProxy's stats page (`http://LB01_IP:8404/stats`) shows both backends as green (UP) with their request counts.

## Backend endpoints

| Method & path | Description | Example |
|---|---|---|
| `GET /api/health` | Server name, uptime, cache stats | `/api/health` |
| `GET /api/currencies` | Supported currencies + regions | `/api/currencies` |
| `GET /api/rates?base=USD` | All rates vs base, with name, region and 24h change | `/api/rates?base=RWF` |
| `GET /api/convert?from&to&amount` | Convert an amount | `/api/convert?from=USD&to=RWF&amount=100` |
| `GET /api/history?base&target&days` | Trend (days ∈ 7, 30, 90, 180, 365) with stats | `/api/history?base=USD&target=KES&days=90` |

Errors are always JSON: `{"error":{"code":"INVALID_CURRENCY","message":"...","retryable":false}}`.

## Error handling

| Situation | What happens |
|---|---|
| Primary API down, timed out, invalid key or out of quota | Server switches automatically to the fallback API; UI shows a "backup data source" notice |
| Both APIs down, cached data exists | Last good rates are served and marked `stale`; UI shows a warning with **Retry** |
| Both APIs down, no cache | 502 with a clear message; UI shows an error banner with **Retry** |
| Upstream returns bad JSON or an unexpected format | Caught and reported as `UPSTREAM_BAD_JSON` / `UPSTREAM_BAD_FORMAT` |
| Invalid user input (bad code, negative amount, wrong range) | 400 with a specific message; inline field errors in the UI |
| Too many requests | 429 with a friendly message |
| A Node process crashes | systemd restarts it; Nginx returns a JSON "restarting" message; HAProxy routes around the server |
| User offline / slow network | Frontend timeout + "check your connection" message |
| No historical data for a pair | Chart shows "Trend unavailable" while the rest of the app keeps working |

## Tests, CI & Docker

```bash
npm test     # 25 tests: services (failover, caching, stale data), HTTP API (validation, headers), UI logic (filter/sort/quote/CSV)
```
Tests mock the upstream APIs, so they run offline and never use your quota.

**CI:** `.github/workflows/ci.yml` runs the tests on Node 18/20/22 for every push and pull request, then builds the Docker image.

**Docker:**
```bash
docker build -t remitwise .
docker run -p 3000:3000 --env-file .env -e HOST=0.0.0.0 remitwise
```

## Challenges & solutions

- **Keeping the API key secret in a browser app.** Calling the API from frontend JavaScript would expose the key to anyone using DevTools. I built a small Express backend that proxies every request, so the key lives only in a server-side `.env`.
- **Free-tier quota (1,500 requests/month).** With two servers and many users, the quota could run out quickly. I added a TTL cache (the free plan only updates once a day anyway) and an automatic fallback API, so the app keeps working if the quota is hit.
- **The primary API's free plan has no historical data.** I used a second, keyless API with daily snapshots for trends and 24h change. To keep the charts fast, the server samples at most 16 days per range and fetches them in parallel; historical snapshots are cached for a week because they never change.
- **Proving the load balancer works.** Requests looked identical whichever server answered. I added an `X-Served-By` header and a UI badge populated from `SERVER_NAME`, and an `X-LB-Backend` header from HAProxy.
- **Real client IPs behind two proxies.** Rate limiting at first saw every user as `127.0.0.1` (Nginx). Setting Express `trust proxy` to the number of hops (`TRUST_PROXY=2`) fixed it.
- **Rates for weak and strong currencies on one table.** 1 USD = 1,450 RWF but 0.79 GBP, so fixed decimals were useless. I wrote adaptive formatting and added an inverse "cost of 1 unit" column.
- **XSS safety while highlighting search matches.** All data is rendered with `textContent` and DOM nodes, never `innerHTML`, and a strict CSP blocks inline scripts.

## Project structure

```
remitwise/
├── server/
│   ├── index.js              # entry point: config, startup, graceful shutdown
│   ├── app.js                # Express app: routes, security, rate limiting, errors
│   ├── services/rates.js     # API clients, caching, failover, history
│   ├── lib/                  # cache, fetch-with-timeout/retry, validation, errors
│   └── data/regions.js       # currency → region map
├── public/                   # frontend (HTML, CSS, vanilla JS modules)
│   └── js/                   # app.js, api.js, chart.js, logic.js, format.js
├── test/                     # node:test suites (offline, mocked upstreams)
├── deploy/                   # nginx, haproxy, systemd configs + deploy.sh
├── Dockerfile, .github/workflows/ci.yml
├── .env.example, .gitignore
└── README.md
```

## Author

**Shima Kabare Ebenezer**, BSc Software Engineering, African Leadership University
