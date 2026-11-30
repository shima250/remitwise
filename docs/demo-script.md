# Demo video script (target 1:50, hard limit 2:00)

Use OBS or Loom. Record at 1080p and make the browser zoom about 110% so text is readable.

| Time | Screen | Say / do |
|---|---|---|
| 0:00–0:12 | Title slide or app header | "RemitWise shows what your money is worth before you send it: live rates, trends, and the real cost of each remittance provider." |
| 0:12–0:25 | Terminal: `npm install`, `npm start`; open `localhost:3000` | "Locally it's a Node/Express backend. The API key stays in `.env` on the server and never reaches the browser." |
| 0:25–0:50 | Rates table | Type `shilling` in search → filter **East Africa (EAC)** → sort by **24h** → star RWF → tick **Favourites only** → **Export CSV**. |
| 0:50–1:05 | Click the RWF row; trend card | Switch 7D → 1Y. "Low, high, average and change help decide when to send." Change the base currency to EUR. |
| 1:05–1:25 | Remittance comparison | Set 200 USD → RWF, change a provider's FX markup from 1 to 4 and show the "Best" badge move. "Hidden FX markups are often the biggest cost." |
| 1:25–1:45 | Browser on `http://LB01_IP`; terminal beside it | Refresh twice and show the badge go `web-01` → `web-02`. Run the curl loop from the README. Optional: stop web-01 and show the site still works. |
| 1:45–1:55 | Quick flash: DevTools → Network, API error banner | "If an API goes down, it fails over to a backup source or serves cached data with a warning." |
| 1:55–2:00 | GitHub repo | "Code, deployment steps and credits are in the README." |
