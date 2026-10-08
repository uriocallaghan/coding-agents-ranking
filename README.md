# Coding Agents Ranking

A live, visual ranking of AI coding models and agents, served at **[ranking.uriocallaghan.com](https://ranking.uriocallaghan.com)**.

It merges:

- **[Artificial Analysis](https://artificialanalysis.ai/)**: Coding Index, Agentic Index, Intelligence Index, price and speed (official API v2, free tier).
- **[Arena](https://arena.ai/leaderboard)**: the Code leaderboard (Bradley–Terry score from human votes) and the Agent leaderboard (net improvement of real coding-agent sessions). Arena has no public API, so these are read from the open [arena-ai-leaderboards](https://github.com/oolong-tea-2026/arena-ai-leaderboards) daily snapshot.

By default every model is compared at its **standard effort**: the reasoning level its provider ships by default. You can switch to every published level.

## How it stays fresh

`.github/workflows/update-data.yml` runs every 6 hours (and on demand):

1. `npm run fetch` pulls both sources, matches models across them, picks the standard effort per model and writes `public/data/ranking.json`.
2. If the data changed, the bot commits it to the branch it ran on (the default branch for scheduled runs), and Netlify rebuilds the site.

If a source fails, the last good copy in `data/sources/` is used and the site shows a "stale" notice. A compact daily history is kept in `data/history/`.

### Setup

1. Add a repository secret **`AA_API_KEY`** (create one at artificialanalysis.ai → API key management). Without it, the fetcher falls back to a public daily mirror of the same free endpoint.
2. In Netlify, link the `ranking-uriocallaghan` project to this repository (production branch = the repo's default branch) and add the custom domain `ranking.uriocallaghan.com`.
3. Optional: create a Netlify build hook and save its URL as the secret **`NETLIFY_BUILD_HOOK`**. The workflow calls it after each data commit, which avoids "pending approval" builds for bot commits on private repos.

## Configuration

- `config/standard-effort.json`: which effort counts as "standard" per provider, with per-model overrides.
- `config/aliases.json`: manual Arena → Artificial Analysis name matches.

## Development

```sh
npm install
npm run fetch      # refresh data (AA_API_KEY optional)
npm run dev        # http://localhost:5173
npm test           # parsing, matching and Pareto tests
npm run build
```

Stack: Vite + TypeScript + D3 (no framework), Inter and JetBrains Mono, deployed on Netlify.

Data © their respective sources. This project is not affiliated with Artificial Analysis or Arena.
