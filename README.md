# Sour Buy

> Your phone might be sour. Our offer shouldn't be.

Transparent, condition-based iPhone buyback — cracked glass welcome. Next.js (App Router) + Supabase Postgres, hosted on Render.

## Quick start

```bash
cp .env.example .env.local   # add your Supabase pooler URL
npm install
npm test                     # pricing engine, catalog, territory tests
npm run dev
```

## Where things live

| Path | What |
|---|---|
| `lib/pricing/engine.ts` | The pricing engine (pure, fully unit-tested) |
| `data/catalog.ts` | iPhone catalog source of truth, every fact tagged with a verification status |
| `data/pricing-defaults.ts` | Defect taxonomy and rule set v1 (business assumptions) |
| `supabase/migrations/` | Schema — the `app` schema is private to the server |
| `scripts/build-seed.ts` | Generates an idempotent seed from the typed data |
| `app/api/*` | Quote, draft autosave, eligibility, challenge, health |
| `BUILD_STATUS.md` | Honest list of what's done, tested, blocked, or missing |
| `docs/OPERATIONS.md` | Deploy, approve pricing, backup and restore |

CI runs on every push and pull request (`.github/workflows/ci.yml`).
