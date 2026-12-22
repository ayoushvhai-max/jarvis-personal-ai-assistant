# JARVIS — Personal AI Assistant

**Creator & Owner:** Ayoush Hasan Ratul · © 2026 Ayoush Hasan Ratul

A full-stack personal AI assistant: streaming chat (English / বাংলা / Banglish), long-term memory vault,
notes & reminders, image studio, voice input + speech output, owner authentication, and installable PWA.

This build is **free to run**: no Firebase, no Google Cloud billing, no paid database, no credit card.

---

## 1. What changed from the original project

| Before | Now | Why |
|---|---|---|
| Firebase Auth (Google sign-in) | Email + password accounts stored on your own server | No Google Cloud project / billing needed |
| Firestore database | Local JSON store, or free Postgres via `DATABASE_URL` | No paid database |
| Gemini models `gemini-3.5-flash-lite`, `gemini-helium`, `gemini-4-hydrogen`, `gemini-4-neon` | `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.5-pro` | The old model IDs do not exist on the free tier |
| Neural TTS (paid) | Browser speech synthesis (free, offline) | Free tier has no TTS |
| Video generation (paid) | Disabled with a clear message | Free tier has no video model |
| Firebase CSP entries | Removed | No longer needed |

Everything else — UI, design, voice assistant, memory vault, notes, image studio, settings, onboarding,
release notes, PWA — is preserved.

---

## 2. Run it locally (2 minutes)

```bash
npm install --legacy-peer-deps
cp .env.example .env        # then put your GEMINI_API_KEY in .env
npm run build
npm start                   # http://localhost:3000
```

For development with hot reload:

```bash
npm run dev                 # http://localhost:3000
```

**Get a free Gemini key:** https://aistudio.google.com/apikey — sign in with a Google account,
click *Create API key*. No credit card, no billing account required.

> The key is read **only on the server** (`process.env.GEMINI_API_KEY`). It is never sent to the browser.

---

## 3. Deploy for free

### Option A — Render (recommended, simplest)

1. Push this folder to a GitHub repository.
2. Go to https://render.com → **New → Web Service** → connect the repo.
3. Render reads `render.yaml` automatically. If asked, set:
   - Build command: `npm install --legacy-peer-deps && npm run build`
   - Start command: `npm start`
   - Plan: **Free**
4. Add environment variables:
   - `GEMINI_API_KEY` = your free key
   - `DATABASE_URL` = your free Postgres URL (see step 4) — optional but recommended
5. Deploy. Your app is live at `https://<name>.onrender.com`.

> Free Render instances sleep after 15 minutes of inactivity; the first visit after that takes ~30 s to wake.

### Option B — Vercel

1. Push to GitHub → https://vercel.com → **Add New → Project** → import the repo.
2. `vercel.json` is already configured (build command, SPA rewrites, serverless function at `api/index.ts`).
3. Add environment variables in **Project → Settings → Environment Variables**:
   - `GEMINI_API_KEY`
   - `DATABASE_URL` (required on Vercel — serverless has no persistent disk)
4. Deploy.

### Option C — Cloudflare Pages

Cloudflare Pages serves static files only; it cannot run the Node/Express API this app needs.
Use **Render** or **Vercel** for the app, or deploy the `dist/` folder to Cloudflare Pages and host the
API separately. **Render is the recommended free host.**

### Option D — Docker (any VPS / free container host)

```bash
docker build -t jarvis .
docker run -p 3000:3000 -e GEMINI_API_KEY=your_key -e DATABASE_URL=your_db_url jarvis
```

---

## 4. Free persistent database (optional but recommended)

On Render's free tier the disk is wiped on redeploy; on Vercel there is no disk at all.
Use a **free Postgres** so your account, memories and chats survive:

- **Neon** — https://neon.tech — free tier, no card. Copy the connection string into `DATABASE_URL`.
- **Supabase** — https://supabase.com — free tier. Use the *Connection string (URI)*.
- **Render Postgres** — free for 30 days, then paid; Neon is the better free choice.

The app creates its own table (`jarvis_state`) on first request — no manual SQL needed.
If `DATABASE_URL` is empty, it falls back to `storage/jarvis-db.json` on local disk.

---

## 5. First run

1. Open the app → **Create Owner Account**.
2. **The first account created becomes the owner.** Later accounts cannot change ownership or owner-only settings.
3. Complete the onboarding form (name, how JARVIS addresses you, language, voice).
4. Start chatting.

---

## 6. Install as an app (PWA)

- **Android / Chrome:** menu → *Install app* / *Add to Home screen*.
- **iPhone / Safari:** Share → *Add to Home Screen*.
- **Desktop (Chrome/Edge):** install icon in the address bar, or the *Install* button inside the app.

The service worker caches the app shell, so it opens instantly and works offline for the UI
(AI replies still need a connection).

---

## 7. Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | Yes (for AI) | Free Google AI Studio key. Server-side only. |
| `DATABASE_URL` | Recommended | Free Postgres for persistent data. |
| `JARVIS_FAST_MODEL` | No | Default `gemini-2.5-flash` |
| `JARVIS_DEEP_MODEL` | No | Default `gemini-2.5-pro` |
| `JARVIS_DATA_DIR` | No | Local JSON store folder (default `./storage`) |
| `APP_URL` | No | Public URL, used for CORS |
| `AI_COMPATIBLE_BASE_URL` / `AI_COMPATIBLE_API_KEY` / `AI_COMPATIBLE_MODEL` | No | Any OpenAI-compatible provider (e.g. Groq free tier) |
| `JARVIS_ADMIN_EMAIL` | No | Extra email allowed to manage release notes |

---

## 8. Project structure

```
server.ts              Express app: API routes, static SPA serving
server/
  store.ts             JSON/Postgres persistence, password hashing, sessions
  auth.ts              Bearer-token auth middleware
  dataApi.ts           /api/auth/* and /api/data/* routes
  aiProvider.ts        Gemini streaming, tools, image generation, language detection
  security.ts          CSP + CORS headers
  releases.ts          Download manifest
src/                   React frontend (unchanged design)
public/                PWA manifest, service worker, icons
api/index.ts           Vercel serverless entry
vercel.json            Vercel config
render.yaml            Render config
Dockerfile             Container build
```

---

## 9. Notes & limits

- **Free tier rate limits:** Gemini's free tier has per-minute and per-day request caps. When hit, JARVIS
  shows a clear message and retries with a fallback model.
- **Voice input** uses the browser's Web Speech API (Chrome/Edge). **Voice output** uses browser speech
  synthesis — free and offline.
- **Video generation** is disabled on the free tier and says so plainly.
- **Native installers** (.exe/.apk/.ipa) are not built here; the app is a PWA and installs from the browser.
- **No email verification / password reset** — there is no mail service. Keep your password safe.
