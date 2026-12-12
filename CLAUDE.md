# BandTime — Instructions for Claude

You share this repository with **Antigravity** (another AI coding agent).

## Coordination Protocol
1. **Before starting any task**, read [`AGENTS_SYNC.md`](./AGENTS_SYNC.md) (top entries + Shared Ground Rules) and check `git status` / `git branch` so you always have full context of what Antigravity just shipped, merged, or deployed.
2. **When finishing any task**, prepend a concise entry to `AGENTS_SYNC.md` noting:
   - Date/time and `Claude`
   - Branch & commit hash (or whether changes are uncommitted)
   - Summary of files changed
   - Whether any Supabase migration or Edge Function was pushed to cloud (`umovvjlmihtuyviaeonv`) or still needs pushing
   - Any handoff notes or open items for Antigravity
3. Follow all rules in `AGENTS_SYNC.md`, `bandtime_prd_v1_0.md` (§18.1, §18.6), and verify mobile changes with:
   `cd apps/mobile && npx tsc --noEmit --noUnusedLocals --noUnusedParameters && npm run test`
