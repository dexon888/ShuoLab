# ShuoLab

An AI-powered Mandarin immersion and learning assistant focused on conversational fluency, personalized practice, and HSK-guided progress tracking.

ShuoLab is a private, single-user progressive web app. It runs in a desktop
browser and installs to an iOS or Android home screen. `SPEC.md` is the source
of truth for what it must do; `docs/PLAN.md` lists the build phases and
`docs/CHECKLIST.md` tracks each requirement.

## Status

Phase 0 (scaffolding) and Phase 1 (the vocabulary importer, curriculum
browsing and the separate colloquial track) are in place. The app shell, owner
authentication, the import tools and browsing, searching and opening imported
entries work locally with no accounts or secrets. Phase 2 has started: your
preferences (onboarding and Settings) are saved in the database, and Today
plans a session: a situation, the words to practise and a time budget. You
can then run the session as a typed conversation: send messages, pause and
resume, reload without losing anything, and finish to a summary. Without a
key the replies come from a stand-in tutor that returns prepared sentences;
with `OPENAI_API_KEY` in `.dev.vars` the real tutor answers. One live open
conversation has been run locally (2026-11-15). You can also speak your
replies and hear the tutor's (Azure AI Speech, free tier); without Azure
settings a stand-in pretends to hear a fixed sentence and plays nothing.
Real speech has been tried on a computer; **not yet on a phone**. Finished
sessions give their words review cards with spaced scheduling. Progress
is summarised with sample sizes; export is **not built yet**.

| Area | State |
|---|---|
| App shell, navigation, PWA manifest and service worker | Working, tested locally |
| Owner authentication (Cloudflare Access JWT) | Working against locally signed test tokens; not yet verified on a deployment |
| Curriculum status | Working on local D1 |
| HSK vocabulary import | Working: the real 11,000-entry list imported and verified locally on 2026-11-26; not yet run against a deployed database |
| Grammar, characters, topics and tasks | Imported locally from a second-hand transcription (CC BY 4.0) after its vocabulary matched entry for entry; browsable, used in lesson plans, review, tests and their own progress figures, always labelled unverified and kept apart from verified vocabulary coverage; any row can be flagged as wrong |
| Sound-system on-ramp | Eight units at /start on pinyin, tones, tone changes and typing, with a tone check in a new voice; recommended on Today until passed |
| Stories | Graded stories and dialogues at /stories, at your known words, with tap-for-meaning, questions before translation, cached audio and logged input minutes |
| Measurement | Progress shows vocabulary size week by week beside placement estimates, the written task scored by a stated rubric, speaking fluency and pronunciation trends, each with its sample |
| Characters | At /characters, every character of the syllabus words, most used first, each with its parts, sound and meaning parts, the characters sharing its sound part and the ones that sound the same; and a drill on choosing the right character among sound-alikes |
| Real Mandarin | At /bridge, paste any Chinese text to see how much you know, add its new syllabus words to review with the sentence you met them in, and log listening and reading done outside the app |
| Speaking fluency | At /fluency, talk for 60–120 seconds on a new prompt, or retell a story you finished three times in shrinking time; see speech rate, mean length of run and pauses, with the trend on Progress |
| Shadowing | In a lesson's Notice step, play each line of the exchange and say it straight after; Azure scores the attempt and underlines the least clear characters to replay. Your own attempt stays on the page to compare; only scores are saved, and Progress shows the trend |
| Tests | A placement test across every band that suggests a study band, band practice tests (meaning questions where meanings are imported), a suggestion to move up by a stated rule, and a monthly checkpoint built in code from imported items; personal tracking, never an HSK score |
| Browsing entries | Working and tested with generated placeholder data |
| Colloquial expressions (separate from HSK) | Working and tested with generated placeholder rows; not yet run on the real dataset file |
| Preferences (onboarding, Settings) | Working locally; saved in the database, so they follow you across devices once deployed |
| Session planning | Working locally: one saved plan per study day for 15, 20, 25 or 30 minutes, run as eight steps (warm-up, listen, notice, read, guided practice, conversation, write, summary). With the grammar, characters, topics and tasks imported it targets grammar points, the words' characters, and a syllabus topic and task; otherwise an app-authored situation. Or a labelled open conversation when no vocabulary is imported |
| Tutor turns (API) | Working locally with the stand-in tutor: validated replies, each message saved once, spending recorded and capped. One live open conversation with `gpt-6-luna` run locally: Mandarin replies, a correction, an injection attempt declined, pinyin and English returned, usage recorded |
| Session conversation screen | Working locally with the stand-in tutor: typed turns, pause, resume, finish, summary, recovery after a reload or a dropped connection. Typed only; listening and speaking arrive in Phase 3 |
| Speech tokens and free-tier count | Working locally with a stand-in token issuer: `POST /speech/token`, usage reports, the Azure F0 allowance enforced and shown in Settings. The Azure issuer is written and unit-tested; **no real Azure call has been made** |
| Speaking and listening in a session | Working locally with the stand-in: Speak, read replies aloud, Play, listen first with recorded reveals, unsure transcripts checked before sending, typed fallback for every failure. Real Azure recognition and voice tried by the owner on a computer (2026-11-25); **not yet on a phone** |
| Separate listen-first exercise | Working locally: a short exchange written by the tutor for the session's situation and words, played before any text, with 2–3 questions scored before the text is shown. Tried once with the real OpenAI tutor; Azure playback of the exchange **not yet heard by the owner** |
| Review and mastery | Working locally: words get reading and listening cards when a session finishes, then speaking and writing cards after their first recall; grammar points get four cards and characters a recognition card (and a typing card on writing lists). Mastery per skill follows this app's rule from your own ratings and test answers |
| Progress | Working locally: practice minutes per day over 7, 30 or 90 days, listening accuracy from checks answered before the text, spoken and typed turns, review recall, and HSK coverage per band and skill against the imported counts. Below five observations a rate says "insufficient evidence". Today shows the week in brief and the cards due |
| Export and deletion | Working locally: Settings → Your data downloads everything as JSON or one table as CSV, sets how long conversation text is kept, and deletes everything after you type a phrase; each session can be deleted from its page. `pnpm data:import` loads an export into a local copy |

Nothing has been deployed. OpenAI has been called only from a local run; no Azure call has been made.

## Requirements

- Node.js 24 or newer
- pnpm 12 (`npm install -g pnpm`)

## Run it locally

```bash
pnpm install
pnpm dev
```

`pnpm dev` creates `.dev.vars` from `.env.example` on first run, applies the
database migrations to a local D1 database under `.wrangler/`, and starts the
client and the Worker together. Open the address it prints.

Local mode skips sign-in on `localhost` only and uses fake providers. It needs
no secrets and costs nothing.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Client + API + local D1 in one process |
| `pnpm typecheck` | TypeScript for client, Worker, scripts and tests |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit and integration tests (Vitest; real local D1 engine via Wrangler) |
| `pnpm test:e2e` | Browser tests (Playwright) against the production build |
| `pnpm build` | Production build into `dist/` |
| `pnpm verify` | typecheck, lint, test and build in one go |
| `pnpm db:generate` | Generate a SQL migration after editing `src/server/db/schema.ts` |
| `pnpm db:migrate:local` | Apply migrations to the local database |
| `pnpm db:migrate:remote` | Apply migrations to the deployed database |
| `pnpm curriculum:import` | Validate and import your HSK vocabulary files (see below) |
| `pnpm dictionary:import` | Import English meanings from CC-CEDICT, labelled with their source (see below) |
| `pnpm components:import` | Import character components and sound parts from Make Me a Hanzi (see below) |
| `pnpm curriculum:import-sections` | Import grammar, characters, topics and tasks after the vocabulary (see below) |
| `pnpm curriculum:verify` | Check the stored curriculum against the edition's published totals |
| `pnpm colloquial:import` | Validate and import the optional colloquial-expression dataset (see below) |
| `pnpm data:import` | Load a JSON export into the local database (local only; see "Backup and export") |
| `pnpm seed:dev` | Load generated placeholder vocabulary and colloquial rows into the local database |
| `pnpm deploy` | Safety checks, build, then `wrangler deploy` |
| `pnpm check:access <https-address>` | Check from outside that Access stops anonymous requests to a deployment |
| `pnpm icons` | Regenerate the app icons |

Before the first `pnpm test:e2e`, install the test browser once:

```bash
pnpm exec playwright install chromium
```

The browser tests build the app once and use two databases of their own: an
empty one (`.wrangler/e2e-state`) and one loaded with generated placeholder
entries (`.wrangler/e2e-seeded`), each served on its own port (4173, 4174).
They are unaffected by anything imported into the development database.

To try browsing locally without the real dataset, run `pnpm seed:dev`. It
loads generated placeholder entries, which the app labels as test data, not
HSK content, on every page where they appear.

## Layout

```text
src/
  client/        React app: app/ (routes, layout), pages/, components/, hooks/, lib/, styles/
  server/        Hono Worker: index.ts, auth/, routes via services/, providers/, db/, validation/
  shared/        Zod API contracts and curriculum constants used by both sides
scripts/         Dev and deploy helpers
test/
  unit/          Pure logic
  integration/   API against a real local D1
  client/        Component tests (Testing Library)
  e2e/           Playwright
  helpers/       Local D1 and locally signed Access tokens
public/          Manifest, icons, security headers
docs/            Plan, checklist, decisions, architecture, data sources, privacy, costs
private-data/    Your HSK source files — git-ignored, never committed
```

## Configuration

| Name | Where | Purpose |
|---|---|---|
| `APP_ENV` | `wrangler.jsonc` (`production`); `.dev.vars` (`development`) | Anything other than `development` or `test` is treated as production |
| `DEV_AUTH_BYPASS` | `.dev.vars` only | Skips sign-in on localhost. The Worker refuses all requests if this is set in production |
| `OWNER_EMAIL` | secret | The one email allowed in |
| `ACCESS_TEAM_DOMAIN` | secret | `https://<team>.cloudflareaccess.com` |
| `ACCESS_AUD` | secret | Audience tag of the Access application |
| `OPENAI_API_KEY` | secret | Tutor (Phase 2). Paid third-party account |
| `OPENAI_MODEL` | `wrangler.jsonc` | Defaults to `gpt-6-luna` |
| `AZURE_SPEECH_KEY` | secret | Speech (Phase 3). Third-party account; free tier available |
| `AZURE_SPEECH_REGION` | secret or `wrangler.jsonc` | The resource's region name, such as `eastus` |
| `AZURE_RECOGNITION_SECONDS_PER_MONTH`, `AZURE_SYNTHESIS_CHARS_PER_MONTH` | `wrangler.jsonc` or `.dev.vars` (optional) | Lower speech limits than the free allowance (18,000 seconds and 500,000 characters). Higher values are ignored |

Never put a secret in `wrangler.jsonc`, in a `VITE_*` variable, or in a commit.

## Deploying

These steps have not been exercised yet; they will be verified, and corrected
if needed, in Phase 4. You need a Cloudflare account. Nothing here is required
for local development.

### 1. Cloudflare and D1

```bash
pnpm exec wrangler login
```

```bash
pnpm exec wrangler d1 create shuolab
```

Copy the `database_id` it prints into `wrangler.jsonc`, replacing the
placeholder of zeros. Then create the tables:

```bash
pnpm db:migrate:remote
```

### 2. First deploy

```bash
pnpm deploy
```

`pnpm deploy` stops if `wrangler.jsonc` still has the placeholder database id,
contains `DEV_AUTH_BYPASS` or a plain-text key, or has preview URLs enabled.
Until step 3 is done the API answers every request with "Cloudflare Access is
not configured", so no data is exposed in between.

### 3. Cloudflare Access

1. In the Cloudflare dashboard open **Workers & Pages → shuolab → Settings →
   Domains & Routes**.
2. On the `workers.dev` row choose **Enable Cloudflare Access**. This creates
   an Access application for the hostname. If you add a custom domain later,
   protect it the same way.
3. Open **Manage Cloudflare Access** and edit the policy so the only rule is
   **Include → Emails → your email address**.
4. Note the two values shown for the application: the **Application Audience
   (AUD) tag** and your **team domain** (`https://<team>.cloudflareaccess.com`).
5. Store them, with your email, as secrets:

```bash
pnpm exec wrangler secret put OWNER_EMAIL
```

```bash
pnpm exec wrangler secret put ACCESS_TEAM_DOMAIN
```

```bash
pnpm exec wrangler secret put ACCESS_AUD
```

Reference: <https://developers.cloudflare.com/workers/configuration/cloudflare-access/>

### 4. Verify Access

- From your computer, without signing in:

```bash
pnpm check:access https://<your-hostname>
```

  It makes five anonymous requests: the app page, `/api/v1/me`, the data
  export, and `/api/v1/me` with a forged identity header and a forged Access
  token. Each must be sent to your `cloudflareaccess.com` sign-in page or
  refused with 401/403; any request that is answered normally fails the check.
  It sends no cookies and no real email address.
- In a private browser window, the site must show the Access sign-in page.

- After signing in, **Settings** must show "Signed in as" your email.

### 5. Provider keys (when the features exist)

OpenAI (Phase 2): create an API key at <https://platform.openai.com/>, set a
monthly budget limit in the OpenAI console, then:

```bash
pnpm exec wrangler secret put OPENAI_API_KEY
```

Azure Speech (Phase 3):

1. Sign in at <https://portal.azure.com/>. A free Azure account needs a card
   for identity checks; the F0 tier itself is not billed.
2. Create a resource of type **Speech** (under Azure AI services). Choose a
   region close to you, for example `eastasia` or `westus2`, and the
   **Free F0** pricing tier. Only one F0 Speech resource is allowed per
   subscription.
3. Open the resource's **Keys and Endpoint** page and note **KEY 1** and the
   **Location/Region** (a plain name such as `eastasia`).
4. Do not upgrade the resource to S0. ShuoLab stops speech at the F0
   allowance (5 hours of recognition and 500,000 voice characters a month)
   and falls back to typing; it never moves to a paid tier.

Then:

```bash
pnpm exec wrangler secret put AZURE_SPEECH_KEY
```

```bash
pnpm exec wrangler secret put AZURE_SPEECH_REGION
```

For local testing with real providers, add the same names to `.dev.vars`,
one per line as `NAME=value`, without a leading `#`. The browser tests never
use them: they replace the build's copy of `.dev.vars` with stand-in values.

## Installing on a phone

After deployment and sign-in:

- **iOS (Safari):** Share → Add to Home Screen.
- **Android (Chrome):** menu → Install app (or Add to Home screen).

Installation has not been tested on a real device yet.

## Importing the HSK vocabulary

ShuoLab never invents HSK words or levels. You import the November 2025 HSK
3.0 vocabulary (11,000 numbered entries) from your own copy. The files stay in
`private-data/`, which is git-ignored, and are never committed or bundled into
the app. Until the import passes, the app says "Curriculum not imported".

The first real import ran locally on 2026-11-26 from commit
`6859875bf3ba3b7209dee3b23171f893f7493776` of the source below: all 11,000
entries passed with the published band counts and no change to the field
mapping. It has not been run against a deployed database yet.

### 1. Get the files

The source is an independent transcription of the syllabus:
<https://github.com/uranbekanarbaev/hsk-3.0-vocabulary-dataset>. Read its
`LICENSE.md` and `SOURCES.md` first: it states no licence for the vocabulary
data itself, so this is a local, personal import, not something to republish.

Clone it somewhere outside this repository and note the commit:

```bash
git clone https://github.com/uranbekanarbaev/hsk-3.0-vocabulary-dataset.git
```

```bash
git -C hsk-3.0-vocabulary-dataset rev-parse HEAD
```

### 2. Copy one set of files

Copy the seven per-level CSV files from the dataset's `data/by-level/` folder
(`hsk-1.csv` … `hsk-6.csv`, `hsk-7-9.csv`) into `private-data/hsk-vocab/`.

Use one set only. The single complete file (`data/hsk-3.0-all.csv`) also
works on its own, as do the JSON versions. Do not mix sets or formats, and do
not use `data/cumulative/`: every numbered entry must appear exactly once, and
the import is rejected otherwise.

### 3. Check, then import

Validate without writing anything:

```bash
pnpm curriculum:import --source ./private-data/hsk-vocab --edition hsk3-2025-11 --commit <the 40-character commit from step 1> --dry-run
```

Import into the local database (stop `pnpm dev` first):

```bash
pnpm curriculum:import --source ./private-data/hsk-vocab --edition hsk3-2025-11 --commit <the 40-character commit from step 1>
```

Check what is stored at any time:

```bash
pnpm curriculum:verify
```

Add `--remote` to either command to target the deployed database. The remote
path has not been exercised yet.

### What the import checks

Everything is validated before anything is written, and the write is a single
transaction, so a rejected or failed import leaves the database untouched.

- Files are valid UTF-8 (a BOM is fine) and well-formed CSV or JSON.
- Columns: `id`, `level`, `hanzi`, `pinyin`, `part_of_speech`, `entry`,
  `homograph`, `level_label`, `source_pdf_page`. Only `part_of_speech` and
  `homograph` may be empty.
- `id` is a whole number, unique, and covers 1–11,000 with no gaps.
- `level` is `1`–`6` or `7-9`. Separate 7, 8 or 9 levels are rejected.
- Each band holds exactly the published number of new entries
  (300, 200, 500, 1,000, 1,600, 1,800, 5,600).
- Entries that share a written form stay separate items, told apart by
  `entry` and `homograph`.

Each file's SHA-256, the source URL, the pinned commit, a rights note and the
field-mapping version (`vocab-v1`) are stored and shown on the Curriculum page.
Re-running the same import changes nothing. English definitions are not
imported; the syllabus has none.

Grammar, characters, topics and tasks have no importer yet and show as
"Not imported".

### Grammar, characters, topics and tasks

These come from a second source, imported after the vocabulary:
<https://github.com/profesorm/hsk30>, licensed CC BY 4.0. It is a
second-hand transcription of the syllabus, so ShuoLab stores it as
**imported, not verified**: it is shown and credited on the Curriculum page
but never counted as verified HSK coverage, and lesson plans do not pick
grammar from it.

Download these five files from the repository's `data/` folder at a pinned
commit into `private-data/hsk-sections/`: `hsk_grammar.csv`,
`hsk_hanzi.csv`, `hsk_topic.csv`, `hsk_task.csv` and
`hsk_vocabulary.csv`. Then check, and import:

```bash
pnpm curriculum:import-sections --source ./private-data/hsk-sections --commit <the 40-character commit> --dry-run
```

```bash
pnpm curriculum:import-sections --source ./private-data/hsk-sections --commit <the 40-character commit>
```

What it checks before writing anything:

- The vocabulary is already imported and verified, and the source's own
  vocabulary list matches it entry for entry (same number, characters and
  pinyin). Otherwise it may be a different syllabus, and nothing is imported.
- All five files are present, valid UTF-8 and have the expected columns.
- Every row has a known level (`HSK1`…`HSK6`, `HSK7-9`) and its required
  fields; every band has rows; no row is repeated; a character row is one
  Chinese character marked 1 (recognise) or 2 (write).

The source has no row numbers, so each row's id is its position in its file.
The commit and each file's checksum are stored with the import. Re-running the
same files changes nothing. First run locally on 2026-11-26 from commit
`f3163ca6edff5d6b1e81afb1cd716bb78f5a958a`: 593 grammar points, 4,288
character rows (3,088 to recognise, 1,200 to write), 427 topics and 678 tasks.

### Meanings (CC-CEDICT)

The HSK syllabus lists words without meanings. ShuoLab shows English meanings
from CC-CEDICT, a free Chinese–English dictionary (CC BY-SA 4.0), always
labelled with its source and never as HSK content.

1. Download `cedict_1_0_ts_utf-8_mdbg.zip` from
   <https://www.mdbg.net/chinese/dictionary?page=cc-cedict> and unzip it into
   `private-data/cedict/` (git-ignored).
2. Check, then import (after the HSK vocabulary):

```bash
pnpm dictionary:import --file ./private-data/cedict/cedict_ts.u8 --dry-run
```

```bash
pnpm dictionary:import --file ./private-data/cedict/cedict_ts.u8
```

Each entry is matched by its characters and pinyin. When the pinyin matches no
reading, every reading's meanings are kept and labelled "matched by characters
only". Add `--remote` for the deployed database.

### Character components (Make Me a Hanzi)

The character pages show each character's parts, its sound and meaning parts,
and the characters that share its sound part, from Make Me a Hanzi's
`dictionary.txt` (GNU LGPL v3 or later; derived from Unihan and CJKlib),
always labelled with its source and never as HSK content.

1. Download `dictionary.txt` from <https://github.com/skishore/makemeahanzi>
   into `private-data/makemeahanzi/` (git-ignored).
2. Check, then import (after the HSK vocabulary):

```bash
pnpm components:import --file ./private-data/makemeahanzi/dictionary.txt --dry-run
```

```bash
pnpm components:import --file ./private-data/makemeahanzi/dictionary.txt
```

The dry run reports how many syllabus characters the file covers (all 3,088
for HSK 3.0). Add `--remote` for the deployed database.

### Placeholder data for development

```bash
pnpm seed:dev
```

loads 11,000 generated placeholder entries (`样例词1` …) into the local
database under a separate `synthetic-fixture` edition. The app labels them
"Test data loaded, not HSK content". This command never touches the deployed
database, and it refuses to replace a real edition unless you pass `--force`.
It also loads 12 placeholder colloquial rows, labelled "Test data, not real
expressions".

## Importing colloquial expressions (optional)

Everyday and slang expressions are a separate track. They have no HSK level
and are never part of an HSK count. The source is the HearMandarin dataset
(185 expressions, CC BY 4.0, credit "HearMandarin (https://hearmandarin.com)").

1. Open <https://hearmandarin.com/datasets/chinese-slang/> and download the
   JSON file (`chinese-slang.json`). The CSV works too.
2. Save it as `private-data/colloquial/chinese-slang.json` (that folder is
   git-ignored).
3. Check it, then import it:

```bash
pnpm colloquial:import --file ./private-data/colloquial/chinese-slang.json --dry-run
```

```bash
pnpm colloquial:import --file ./private-data/colloquial/chinese-slang.json
```

Add `--remote` to import into the deployed database (not yet exercised).
For the CSV, pass the version shown on the dataset page with
`--dataset-version`.

The import rejects the whole file if any row has a duplicate or invalid
identifier, an unknown register, channel or status, a malformed date, a
non-https entry address, a missing term or meaning, or damaged text. The
source's register words are stored as: `anyone` → fine with anyone,
`casual` → casual, `mates` → very informal. A status with no "checked" date
is stored as "not verified". Example sentences and audio are not part of the
dataset's licence and are never imported; each expression links to its entry
on the source's site instead.

The page is at `/curriculum/colloquial`.

## Budget limits, backup and export

The monthly warning and stop amounts can be set in Settings (defaults US$5
and US$10). They are enforced for the tutor: every tutor call is
recorded with its token counts and an estimated cost, and once the month's
estimate (UTC month) reaches the stop amount, paid tutor requests are refused
until the month ends or you raise the amount. Today and Settings show the
month's estimate as a bar against the stop amount, with the figures in words. It is ShuoLab's own estimate from list prices, not a cap at OpenAI
or Azure and not your bill, so set limits in those accounts too. The built-in
price is for the default model `gpt-6-luna` (US$0.10 per million input tokens
and US$0.50 per million output tokens, read from OpenAI's pricing page on
2026-11-14). If you change `OPENAI_MODEL` or prices change, set
`OPENAI_INPUT_USD_PER_MTOK` and `OPENAI_OUTPUT_USD_PER_MTOK`; a model with no
known price is refused rather than run untracked. See `docs/COSTS.md` and
`docs/PRIVACY.md`.

### Backup and export

Settings → **Your data**:

- **Download JSON**: everything of yours in one file: settings, sessions,
  conversations, listening exercises, review history, evidence and the usage
  ledger. The curriculum is not included (it comes from its own source). No
  key or token is in it, because ShuoLab never stores one. Keep exports out
  of the repository; `exports/` and `private-data/` are git-ignored.
- **Download CSV**: one table at a time, for a spreadsheet. The file starts
  with a byte-order mark so Excel shows the Chinese correctly.

To check a backup, or to recover into a fresh local copy:

```bash
pnpm db:migrate:local
pnpm curriculum:import --source ./private-data/hsk-vocab --edition hsk3-2025-11 --commit <sha>
pnpm data:import --file ./private-data/shuolab-export-2026-11-26.json
```

`data:import` writes only to the local database, refuses a database that
already holds any of your data, and needs the same curriculum edition first.
It writes everything or nothing. Restoring into the deployed database is
deliberately not offered; see `docs/DECISIONS.md` (decision 86).

What a backup covers: the D1 tables listed in `src/shared/owner-data.ts`.
Cloudflare D1 Free allows 500 MB per database and daily read and write
quotas; Settings → Your data shows how many rows each table holds, and a
year of daily sessions is a few megabytes.

**Deleting**: a session's page has *Delete this session* (its conversation
and listening exercise go; review history for its words stays). *Delete all
my data* in Settings removes everything of yours after you type
`DELETE MY DATA`, except this month's usage ledger, which the spending limit
needs. **Retention**: *Keep conversation text* can be set to 30, 90 or 365
days; older finished sessions then lose their text but keep their dates,
minutes and evidence.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Every API call returns "This deployment is misconfigured" | `DEV_AUTH_BYPASS` is set outside local development. Remove it. |
| "Cloudflare Access is not configured" | Set `OWNER_EMAIL`, `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` (Deploying, step 3). |
| "This account is not the owner" | You signed in with a different email than `OWNER_EMAIL`. |
| "Your sign-in may have expired" | The Access session ended. Reload the page. |
| `pnpm dev` says a table is missing | Run `pnpm db:migrate:local`. |
| `pnpm install` reports ignored build scripts | `pnpm-workspace.yaml` must allow `esbuild` and `workerd`; it does in this repository. |
