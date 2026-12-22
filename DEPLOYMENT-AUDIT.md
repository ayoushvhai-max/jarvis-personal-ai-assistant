# JARVIS deployment audit (2026-12-21)

## Changes applied
- Updated the Node.js engine requirement to >=22.18.0.
- Updated Render's NODE_VERSION from 20.20.2 to 22.18.0. The dependency tree includes packages declaring Node >=22.18, so the old Render runtime could produce engine incompatibilities.

## Checks performed
- Inspected the project structure, package scripts, Render/Vercel deployment configuration, auth wrapper, and server entry point.
- Attempted `npm ci --legacy-peer-deps` twice. Dependency installation did not finish within the available execution window, so a production build, TypeScript check, and browser end-to-end tests could not be completed.

## Important deployment requirements / limitations
- Set `GEMINI_API_KEY` as a server-side environment variable. Never commit `.env` or expose the key in frontend code.
- For persistent user accounts, chats, memories and uploads across redeploys, configure a PostgreSQL `DATABASE_URL` (for example a free Neon or Supabase project). Render's ephemeral filesystem is not reliable persistent storage.
- Render free web services can sleep when idle and may take time to wake. Free-tier quotas and provider policies can change.
- The browser voice features depend on browser support; video generation is disabled in this free build.
- Before public launch, test signup/login, owner isolation, chat streaming, memory CRUD, uploads/downloads, mobile/PWA install, and database persistence using a real deployment.

This audit does not claim that all bugs are fixed: full automated build and runtime verification was blocked by dependency installation timing out.
