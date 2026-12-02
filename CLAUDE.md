# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

sm-bracket is an Electron desktop app (Windows-focused) that pulls Super Smash Bros. Melee tournament results from the start.gg GraphQL API into a local SQLite database, then produces power-ranking data: head-to-head (H2H) CSV matrices and Glicko-2 ratings.

## Commands

- `npm install` — install deps (`better-sqlite3` is a native module; it must be built for Electron's Node ABI).
- `npm start` — run the app (`electron src/main.js`).
- `npm run package` — build a Windows portable exe into `dist/` via electron-builder. `npm run app:dir` builds unpacked.
- `npm run schema` — re-fetch the start.gg schema into `docs/` (see below). It uses the API key from `config.json`.
- There are no tests or linter. `npm run sets` points at `src/startggStats.js`, which is gitignored and normally absent.

`NODE_ENV=development` (set in `.env`, loaded by `dotenv` in `main.js`) is required when running from source. Without it, `global.rootPath` resolves to `PORTABLE_EXECUTABLE_DIR`/`APPIMAGE` (packaged-exe paths) and startup fails.

## Runtime files (all relative to `global.rootPath`, all gitignored)

- `config.json` — required at startup. Keys: `startggApiKey`, `startggSetsPageSize` and `startggEntrantsPageSize` (strings, default `"120"` and `"160"`), `database` (DB name without extension). `config.read` migrates older configs that have the single `startggPageSize` key. Editable from the app's settings UI via `updateConfig`. Contains a secret API key: never print or commit it.
- `data/<database>.db` — SQLite DB (WAL mode). Schema is created in `database.initDB`.
- `csv/` — H2H export output (`<ISO timestamp>-<database>.csv`). These files can be very large N×N matrices; don't read them in full. Use `head` or targeted searches.
- `log.txt` — appended by `logging.output`/`outputError`.
- `misc/`, `stats/` — ad-hoc data, not used by the app code.

## start.gg API reference

[docs/startgg-schema.graphql](docs/startgg-schema.graphql) is the full start.gg GraphQL schema, fetched by introspection. Check it before writing or changing a query instead of relying on memory, especially for:
- field names and which fields can be null (no `!`)
- enum values, e.g. `BracketType`
- filter inputs, e.g. `SetFilters` (used by `getEventSetsPage`) and `EventEntrantPageQuery` (used by `getEventEntrantsPage`)

Search it for the type you need, e.g. `^type Set `, `^input SetFilters`, `^enum BracketType`, and read only that block. The whole file is about 15k tokens, so don't read it all. Values that only exist in the data, such as set `state` codes and ruleset IDs, aren't in the schema; test those with a small query. If a field in the schema seems to be missing or wrong, run `npm run schema` to refresh it.

## Architecture

**Process layout**
- `src/main.js` (Electron main) reads the config, calls `initDB`, creates the window, and registers all `ipcMain.handle` channels.
- `src/preload.js` exposes those channels to the renderer as `window.electron.*` via `contextBridge`. To add a feature, add the handler in `main.js`, expose it in `preload.js`, then call it from the renderer.
- Long-running jobs run in `worker_threads`: `dbAddTournament.js`, `dbExportH2H.js` and `dbCalculateGlicko.js`. Each worker gets `config` through `workerData`, recomputes `global.rootPath` and opens its **own** better-sqlite3 connection with `initDB`. Workers send `{error, completed, ...}` messages. For add-tournament, intermediate progress messages are stored in `global.events[id]`, and the renderer polls them through the `tournamentProgress` channel.
- Tournament imports go through a queue in `main.js` and run one at a time (`MAX_CONCURRENT_IMPORTS`). While an event waits, `global.events[id]` is `{ queued: <position> }`. Adding an event that is already queued or running returns the existing import. Batch imports should add events to this queue rather than spawning workers directly.

**Data layer (`src/database.js`)**
- The module holds a single `db` handle and uses the synchronous better-sqlite3 API. Every exported function is still wrapped in a Promise. Many functions resolve, rather than reject, with the error, so callers often can't tell that something failed.
- Tables: `Player`, `NameAlias`, `SlugAlias`, `Tournament`, `Event`, `Match`, `TournamentPlacing`.
- A tournament holds one or more imported start.gg events. `Event.id` is the start.gg event id (stored as TEXT). `Match` and `TournamentPlacing` rows carry both `tournamentSlug` and `eventId`; placings are keyed by `(playerSlug, eventId)`. Deleting a tournament's last event deletes the tournament.
- Databases from before events were tracked are migrated in `initDB` (`migrateToEvents`): each tournament gets a stand-in event with id `legacy-<tournament slug>`. Re-importing the real event moves its sets over (`addMatch` upserts on `matchId`), and `removeEmptyLegacyEvent` then deletes the stand-in.
- Player identity is the start.gg user `discriminator` (8 chars). Entrants with no user account get a synthetic slug: the entrant id in hex, padded to 9 chars so it can't collide with a real discriminator.
- Player merging: `mergePlayer` records `mappedSlug → mainSlug` in `SlugAlias` and rewrites the `Match`, `TournamentPlacing` and `NameAlias` rows to the main slug. Every insert path runs slugs through `getSlugAlias`, so later imports land on the merged player.
- `exportH2H` includes only players with `rating > 0`, so Glicko must be calculated before exporting. `xBound`/`yBound` limit the matrix to the first N players in rating order. Dates are Unix seconds; the renderer passes milliseconds and `main.js` divides by 1000.
- `dbCalculateGlicko.js` resets all ratings, then replays matches one tournament at a time, in tournament order, through the `glicko2` library. Each tournament (all of its events together) is one rating period.

**start.gg (`src/startgg.js`)**
- Every request goes through `startggFetch`, which resolves with the parsed JSON. In the main thread it sends requests through a single Bottleneck limiter and retries network errors, 30s timeouts and 5xx responses with backoff. A 429 pauses every request for 60s (start.gg sends no `Retry-After`; a full window clears the app's own requests), and a request fails after 3 such pauses. The limiter starts requests at least 800ms apart, because start.gg's cap of 80 per 60s is a rolling window; don't switch it to a per-minute reservoir. Pass `PRIORITY_HIGH` for requests the user is waiting on in the UI, so they skip ahead of queued imports.
- Worker threads must not get a limiter of their own: each worker loads its own copy of the module, so concurrent imports would exceed the cap between them. A worker that calls start.gg needs `startgg.createWorkerPort()` passed as `workerData.startggPort` (and in `transferList`). Its `startggFetch` then forwards each request over that port to the main thread's limiter. See the `addTournament` handler in `main.js`.
- Importing an event starts with one request for the event's details plus the first page of sets and of entrants (`getEventFirstPage`). A small event needs nothing more. Otherwise every page of that list is fetched again at full size, in parallel. Everything is fetched before anything is written, and a page that still fails after retries fails the whole import, so a failed event leaves nothing stored. DQ'd sets and sets with missing entrants are skipped.
- start.gg refuses requests that could return more than 1000 objects, counted as perPage × objects per node. A set node costs 8 and an entrant node 6, which is why sets ask only for entrant ids: player details come from the entrants pages. Adding a field to `SET_FIELDS` or `ENTRANT_FIELDS` in `startgg.js` changes the cost; recheck the page sizes and `FIRST_*_PAGE_SIZE` if you do (an oversized request fails with `actual: <count>` in the message).
- Bulk import (`addEvents`) skips events already in the database and queues the rest through the same queue. `bulkProgress` reports a batch's progress and failures, which the renderer shows as one task.

**Renderer (`src/renderer/`)**
- Plain HTML with jQuery; no bundler or framework. `index.js` builds the tabs, tables and pagination. `tasks.js` drives the task/notification panel (functions named `create*/complete*/error*Task`). `autocomplete.js` handles player search for merging.
- Vendored minified libraries (jQuery, FontAwesome) live in `static/js/`. Don't edit them.