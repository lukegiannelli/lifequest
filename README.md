# 🍯 Life Quest

A honeycomb life tracker: realms, quests, habits, savings jars, chapters, bosses and crossroads.

**Live:** https://lukegiannelli.github.io/lifequest/ — open on your phone, then Share → Add to Home Screen.

- `index.html` – the whole app (no build step). Your data is **not** in this repo: it loads after you sign in and lives in a private, owner-only Supabase table (`lifequest_state`).
- `sw.js` – offline cache. Bump `CACHE` when you change files.
