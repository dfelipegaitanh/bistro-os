## Summary
- 

## Changes
- 

## Verification
- [ ] `npm test && npx tsc --noEmit` passed
- [ ] `npm run test:integration` passed (when touching orders, DB, API, admin, ratings, or finance)
- [ ] `node .agents/skills/bloque-guide/scripts/verify-bloque-guides.mjs` passed (when touching `docs/bloques/` or `docs/commits/`)

## Bistro OS Checklist
- [ ] Work comes from `dev` (or a feature branch from `dev`), never direct commits/pushes to `main`
- [ ] No secrets (`.env`), local database files (`data/pglite_db`), or `.next/` committed
- [ ] `README.md` evaluated per `.agents/rules/sync_readme.md`
