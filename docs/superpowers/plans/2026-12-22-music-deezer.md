# Music (Deezer) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Track music like series (artist = work, album/EP/single = season, track = episode), sourced from Deezer.

**Architecture:** `api/deezer.js` proxies Deezer (no key, no CORS). `src/catalog/deezer.js` replaces `spotify.js` and produces the existing work shape, so statuses, progress and calendar are reused. Spotify is removed.

**Tech Stack:** React, Vite, Vercel functions in `api/`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-music-deezer-design.md`

## Global Constraints

- No new dependency, no API key, no new environment variable.
- Branch `feat/music-deezer`, created from the current branch before Task 1.
- Commands run in Docker (see `Makefile`), never on the host. Below, `T <file>` means `docker compose run --rm --no-deps web sh -c "pnpm exec vitest run <file>"`.
- Season number = Deezer album id. Never a rank.
- Releases: `record_type` `album`, `ep`, `single`; `compile` excluded. Oldest first. At most 100.
- UI copy in both `src/i18n/fr.json` and `en.json` if a string is added.

## Review Focus

- Deezer answers `200` with `{ "error": … }` when the quota is exceeded: must fail, never store an artist with missing albums (Tasks 1, 2).
- Multi-disc album: track numbers must stay unique (Task 2).
- New release on refresh: already checked tracks stay checked (Task 2).
- Album without `release_date`: not counted as aired (Task 2).
- Artist with no release: work with empty `seasons`, no crash (Task 2).

---

### Task 1: Deezer proxy

**Files:**
- Create: `api/deezer.js`, `tests/api/deezer.test.js`
- Modify: `api/_lib/serverHttp.js`, `tests/api/esm-import.test.js`

**Interfaces:**
- Produces: `GET /api/deezer?path=<path>&q=&limit=`, returning Deezer's JSON. Exports `handler(req, res)` and default `authenticated(handler)`, like `api/tmdb.js`.
- Allowed paths: `/search/artist`, `/artist/<digits>`, `/artist/<digits>/albums`, `/album/<digits>/tracks`. Allowed params: `q`, `limit`.

- [ ] **Step 1: Write the failing test.** Stub `globalThis.fetch` and a `res` object, then assert:
  - `path: '/user/1'` → status 400, fetch not called.
  - `path: '/artist/27/albums', limit: '100'` → fetch URL `https://api.deezer.com/artist/27/albums?limit=100`.
  - upstream 200 `{ error: { code: 4 } }` → status 502, no `Cache-Control` header.
  - upstream 200 `{ error: { code: 800 } }` → status 404.
- [ ] **Step 2:** `T tests/api/deezer.test.js`, expected FAIL (module missing).
- [ ] **Step 3: Implement.** Use `onlyGet` and `pickParams`. Do not use `forward`: it would relay and cache the 200 error body.
- [ ] **Step 4:** Register `deezer` in `HANDLERS` of `serverHttp.js`; add `'deezer'` to the list in `esm-import.test.js`.
- [ ] **Step 5:** `T tests/api`, expected PASS. Commit `feat(api): add Deezer proxy`.

### Task 2: Deezer catalog source, Spotify removal

**Files:**
- Create: `src/catalog/deezer.js`, `src/catalog/deezer.test.js`
- Modify: `src/catalog/search.js`, `search.test.js`, `fetchWork.js`, `fetchWork.test.js`, `src/data/refreshClient.js`, `src/hooks/useAppData.test.js`, `api/_lib/serverHttp.js`, `tests/api/esm-import.test.js`
- Delete: `src/catalog/spotify.js`, `spotify.test.js`, `api/spotify-token.js`

**Interfaces:**
- Consumes: `/api/deezer` (Task 1), `http` from `./http.js`.
- Produces:
  - `deezerSearch(query: string): Promise<Array>` — same fields as `spotifySearch`, with `source: 'deezer'`, `id: 'deezer-<artistId>'`, `category: 'musique'`, `genre: 'Divers'`, `poster: picture_medium`.
  - `deezerGetWork(artistId: string): Promise<object|null>` — same shape as `spotifyGetWork`; `seasons: [{ n: <album id, number>, name, release: <ms|null>, episodes: [{ n, title, air }] }]`.

- [ ] **Step 1: Write the failing tests.** Mock `http` by URL. Fixtures: an artist; albums returned newest first: a two-disc `album` (id 30, track_position 1 on both discs), a `single` (id 20), a `compile` (id 10), an `ep` without `release_date` (id 40).
  - `seasons.map(s => s.n)` equals `[20, 30, 40]` (dated oldest first, undated last).
  - season 30 `episodes.map(e => e.n)` equals `[1, 2]`.
  - season 40 `episodes[0].air === Infinity` and `release === null`.
  - adding a newer album to the fixture leaves the `n` of the existing seasons unchanged.
  - `/artist/<id>` answering 404 → `null`.
  - a tracks call answering 502 → `deezerGetWork` rejects.
  - no album → `seasons` equals `[]`.
  - search maps to `{ id: 'deezer-27', title: 'Daft Punk', category: 'musique' }`.
- [ ] **Step 2:** `T src/catalog/deezer.test.js`, expected FAIL.
- [ ] **Step 3: Implement.** Albums with `limit=100`, tracks with `limit=100`. Track `n` = index + 1. Fetch tracks in groups of 5, groups in series. Deezer's quota is about 50 requests per 5 s (unverified), so wait 500 ms between groups. Any non-ok response other than the artist 404 throws. Mark the limits with a `shortcut:` comment.
- [ ] **Step 4: Swap the source.** `search.js` uses `deezerSearch` for `musique`. `fetchWork.js` pattern `/^deezer-(\d+)$/`. `REFRESHABLE_SOURCES`: `spotify` → `deezer`. Delete the three Spotify files and their `HANDLERS` and test-list entries. Update the tests that name Spotify.
- [ ] **Step 5:** `T`, full suite, expected PASS. Commit `feat(catalog): replace Spotify with Deezer`.

### Task 3: Enable music in the UI

**Files:**
- Modify: `src/lib/domain.js`, `src/components/detail/SeasonList.jsx`, `DetailView.jsx`, `src/components/calendar/CalendarView.jsx`, `src/components/modals/EpisodeModal.jsx`, `SearchModal.jsx`, `src/components/library/LibraryView.jsx`, `src/components/stats/StatsView.jsx`, `src/components/profile/ProfileView.jsx`
- Test: `src/lib/domain.test.js`

**Interfaces:**
- Produces: `seasonLabel(work, season): string` in `domain.js`.

- [ ] **Step 1: Write the failing test.**

```js
expect(seasonLabel({ category: 'musique' }, { n: 302127, name: 'Discovery' })).toBe('Discovery')
expect(seasonLabel({ category: 'series' }, { n: 3, name: 'Saison 3' })).toBe('S3')
```

- [ ] **Step 2:** `T src/lib/domain.test.js`, expected FAIL.
- [ ] **Step 3:** Implement it and use it everywhere `S{n}` is written: `epLabel` (add `musique` to the season categories), next-episode block of `DetailView`, the two rows in `CalendarView`, the `EpisodeModal` label. Check with `grep -rnE 'S\$?\{[^}]*(\.n|sNum)' src`: only `seasonLabel` remains.
- [ ] **Step 4:** Remove the `disabled` / "coming soon" handling for `musique` in `SearchModal` and `LibraryView`, including imports left unused.
- [ ] **Step 5:** Add `musique: 4` (minutes per track) to `RUNTIME` in `StatsView` and `ProfileView`; without it a track counts as 42 minutes.
- [ ] **Step 6:** `T`, expected PASS. Commit `feat(ui): enable music`.

### Task 4: Hosts, docs, verification

**Files:**
- Modify: `vercel.json`, `vite.config.js`, `.env.example`, `README.md`, `PRODUCT.md`, `public/llms.txt`

- [ ] **Step 1:** `vercel.json` `connect-src`: replace `https://api.spotify.com` with `https://cdn-images.dzcdn.net`.
- [ ] **Step 2:** `vite.config.js`: add a poster cache rule for `^https:\/\/cdn-images\.dzcdn\.net\/.*`, same options as the `image.tmdb.org` rule.
- [ ] **Step 3:** Remove `SPOTIFY_*` from `.env.example` and README; name Deezer in README, PRODUCT.md and `llms.txt` (music search is no longer "coming soon").
- [ ] **Step 4:** `make ci`, expected exit 0.
- [ ] **Step 5:** In the running app: search "Daft Punk" in the Music tab, add, check one track, one album, refresh the page. Progress persists, album names shown, posters load, no console error.
- [ ] **Step 6:** Commit `chore: switch hosts and docs to Deezer`.
