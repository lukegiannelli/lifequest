# Life Quest — notes for Claude Code

⚠️ **This repo is PUBLIC and served live on GitHub Pages.** Every file here is readable by anyone at `lukegiannelli.github.io/lifequest/`, and git history keeps it forever.

**Never commit personal info here:** no names of people, addresses, money, health, relationships, tokens or keys.

- **Luke's context** (who he is, how he likes to work, his docs) lives in the **private** repo `lukegiannelli/lifequest-brain`. Add it to the session and read its `CLAUDE.md` before working on this app. Read from it; never copy from it into this repo.
- **App data** lives in the private Supabase table `lifequest_state` (owner-only). The app loads it after sign-in. Keep it that way.
- **Secrets** (like `LQ_TOKEN`) belong in Supabase Edge Function secrets, never in code.

If a task seems to need personal info inside this repo, stop and ask Luke first.
