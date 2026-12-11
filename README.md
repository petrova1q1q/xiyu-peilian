# 西语陪练 · 商务午餐角色扮演

Merry Shipmas 2026 hackathon entry. A web app where the user (Elías, a salesperson)
chats in Spanish with an AI playing Carlos, a Mexican business client, over a business lunch.

## What it does

- 6 business-lunch scenarios from Shen's EN/ES/ZH corpus （在餐厅见到客户 → 晚餐庆祝签约成功）
- Chat in Spanish; the AI stays in character and in the lunch setting
- One short correction per message when there is a real mistake (corrected Spanish + one-line Chinese note)
- 提示 button: suggests one natural Spanish reply
- Vocabulary panel: scenario target words (ES + ZH), tap to insert
- Session summary: turns, vocab used, corrections, AI encouragement

## Files

- `server.js` — plain Node 24, no npm deps. Serves `public/` + `/api/*` (proxies to Groq server-side only)
- `public/index.html` — single-page app, mobile-first, Chinese chrome + Spanish dialogue
- `data/scenarios.json` — the 6 scenarios (built by `data/build-scenarios.py` from Notion snapshots + 4000-word list; read-only, no Notion edits)
- `start.sh` — loads `GROQ_API_KEY` from `~/.fcc/.env` and starts the server

## Run locally

```bash
cd ~/workspace/merry-shipmas/spanish-tutor
./start.sh            # listens on http://localhost:3000
```

## Deploy

Live on Railway (verified 2026-12-11 00:34 and again 07:49 HKT): https://xiyu-peilian-production.up.railway.app — homepage, 6 scenarios and chat all working; `/api/health` returns `{"status":"ok"}`. Free trial ($5 / 30 days); the service sleeps after 5–10 min idle, so open it once before a demo to wake it. See `DEPLOY.md` for the deployment history and alternatives.
