# Demo video — word-for-word transcript

Companion to [`demo-script.md`](demo-script.md) (shot list). This file is what you *say*.

**Hard limit 2:00 — the brief says the video "should strictly not exceed two minutes."**
Narration below is ~268 words ≈ **1:47** at a natural 150 wpm, leaving ~13s of silent room for the
demo beats (CSV download, badge moving, page refresh). Time yourself once before recording.

## What the brief requires this video to show

| Requirement (from the brief) | Covered at |
|---|---|
| "how to use your application locally" | 0:10–1:27 |
| "how to access it via the load balancer" | 1:38–1:56 |
| "highlight the key features and functionalities" | throughout |
| "showcasing the user interaction" | 0:22–0:48 (search / filter / sort) |
| "the application's response to various inputs" | 1:27–1:38 (invalid input + upstream failure) |

Rubric lines the visuals are aimed at: Purpose & Value (10), API Usage incl. secure keys (15),
Error Handling (10), User Interaction (15), Deployment + Load Balancer (20), UI & Data Presentation (10).

---

## Before you hit record

- [ ] `npm start` running; `localhost:3000` loaded and warm (rates fetched, no spinner)
- [ ] Second tab on `http://LB01_IP`; terminal sized beside it, already SSH'd into web-01
- [ ] Browser zoom ~110%, DevTools closed, bookmarks hidden, notifications off
- [ ] `Reset examples` clicked so provider rows match the script
- [ ] Rehearse 1:05 and 1:27 — the only beats with timed interactions

---

## Transcript

### 0:00–0:10 · Title / app header — *purpose & value*
> "I'm Shima Kabare Ebenezer — this is RemitWise. Families sending money across African borders lose
> more to hidden exchange-rate markups than to the fees they're quoted. RemitWise makes that cost visible."

---

### 0:10–0:26 · Terminal → app — *API usage & key security*
> "Running locally: a Node and Express backend. The browser only ever calls my own API, so the
> exchange-rate key stays in a server-side dot-env file and never reaches the client. Rates come from
> ExchangeRate-API; history from Fawaz Ahmed's currency API."

*On screen:* `npm start` → `localhost:3000`. Optionally flash `.env.example` to show no key is committed.

---

### 0:26–0:50 · Rates table — *user interaction: search, filter, sort*
> "A hundred and sixty live currencies. Searching 'shilling' finds the Kenyan, Ugandan and Tanzanian
> ones, with the match highlighted. I'll filter to the East African Community, sort by twenty-four-hour
> change, and export this filtered view to CSV."

*On screen, in order:* type `shilling` → region **East Africa (EAC)** → click the **24h** header →
star **RWF** → tick **Favourites only** → **Export CSV** (let the download land).

---

### 0:50–1:05 · Trend card — *data presentation*
> "Clicking any row charts that pair — seven days to a year, with low, high, average and percent change,
> so you can judge whether today is a good day to send. Switching the base currency to euros recalculates
> everything."

*On screen:* click the RWF row → **7D**, then **1Y** → point at the stats → **Base currency → EUR**.

---

### 1:05–1:27 · Remittance comparison — *the payoff; don't rush it*
> "This is the core. Two hundred dollars to Rwandan francs. Each provider's flat fee, percentage fee and
> FX markup become one honest number — what actually arrives. I'll raise this provider's markup from one
> percent to four, and the 'best' badge moves. Same advertised fee, worse deal."

*On screen:* amount `200`, From `USD`, Recipient gets `RWF` → edit **Mobile money app (example)** FX markup
`1` → `4` → **pause one beat** so the **Best** badge visibly jumps rows.

---

### 1:27–1:38 · Error handling — *"response to various inputs"*
> "Bad input is caught inline before anything is sent. And if the upstream API fails, the server switches
> to a backup source, or serves the last good data with a warning."

*On screen:* in the Converter, type `-5` → inline error appears instantly ("Enter an amount greater than
0, e.g. 250 or 1,000.50") → clear it → cut to the warning banner.

---

### 1:38–1:56 · Load balancer — *deployment*
> "Deployed on two servers behind a HAProxy load balancer. This badge names the server that answered —
> refresh, and it alternates: web-01, web-02. I'll stop web-01: health checks drop it in seconds, and the
> site keeps serving from web-02."

*On screen:* `http://LB01_IP`, refresh twice (watch `server: web-0X`) → `sudo systemctl stop remitwise`
on web-01 → refresh; site still up on web-02. Restart it after the take.

---

### 1:56–2:00 · Close
> "Setup, deployment and credits are in the README. Thanks for watching."

*On screen:* GitHub repo.

---

## If you're running long

Cut in this order — each is self-contained:

1. **"Rates come from ExchangeRate-API; history from Fawaz Ahmed's currency API."** (−5s) — credited in the README, which is where it's graded
2. **Base currency → EUR** (−4s)
3. **The favourites star + "Favourites only"** (−4s) — keep the CSV export, it's the stronger interaction
4. **"so you can judge whether today is a good day to send"** (−4s)

Do **not** cut: the markup change at 1:05, the invalid input at 1:27, or the badge alternating at 1:38 —
those three are the ones the rubric names directly.

## If you're running short

- Read the real numbers in section 1:05: *"Through the bank wire, X arrives; through mobile money, Y."*
- After the failover: *"No sticky sessions needed — the app is stateless, so either server can answer."*
- Show the JSON error shape: `/api/convert?from=USD&to=XX&amount=100` returns a structured 400.

## Delivery notes

- The two numbers at 1:05 are the whole pitch. Slow down and let the badge move on camera.
- Say "dot-env", "web-oh-one", "twenty-four-hour" — don't read punctuation or digits as written.
- Cut between sections; nobody needs a single continuous take.
- Mic only, system audio off, so typing isn't louder than you are.
