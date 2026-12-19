# Player+ Creator's App and Viewing Experience

Source material is in `docs/`. The plan is in `BUILD-PLAN.md`.

## Run it on a phone, in one command

```
npm run phone            # works from any network, through Expo's tunnel
npm run phone -- --lan   # phone and computer on the same Wi-Fi, no tunnel
```

This builds the web app, starts the API, and starts Expo with a QR code. Scan the code with the iPhone's Camera app (Expo Go must be installed). There is no server address to type: the Expo dev server passes `/api` requests on to the API (`apps/mobile/metro.config.js`), so the app talks to wherever it was loaded from, and one tunnel carries everything. Ctrl-C stops it all. The web app is at `http://localhost:8787` on the computer.

## Run the prototype

```
npm install
npm run web:build     # build the web app once; the API then serves it
npm run api           # API and web app at http://localhost:8787
```

The first run prints an administrator email and password (set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to choose them). Sign in, then:

- **Settings → General**: site name, public address, upload limits, whether anyone can register.
- **Settings → Email (SMTP)**: host, port, security, login, sender; "Send test" tries the values before saving. Until email is on, password reset links are written to the server log.
- **Settings → Inference providers**: add Anthropic, OpenAI or any OpenAI-compatible server (Ollama, vLLM), test the connection, and optionally turn on clip screening, which sends a few still frames of each new clip to the chosen model and shows its notes to Reviewers. Advice only.
- **Users**: add people, set roles and badges (Reviewer, Cameraperson, Editor, Director), disable accounts.
- **Events**: shows that accept footage.

Data lives in `./data` (SQLite database, footage, encryption key), which is not committed. FFmpeg on the server is needed for length checks, previews and screening; without it clips are stored as they arrive.

### iPhone app

`apps/mobile` is an Expo (React Native) app, installed separately from the workspaces:

```
cd apps/mobile && npm install
npm start             # shows a QR code
```

Install **Expo Go** on the iPhone, put the phone on the same Wi-Fi as this computer, and scan the code with the Camera app. In the app, enter the address the API prints at start (for example `192.168.1.20:8787`), then sign in or create an account. Pick an event, film a clip of up to 60 seconds or choose one from the library, and submit. Uploads are sent in 4 MB parts, continue after a dropped connection or a restart, and appear under My clips with their review status. Approved clips from everyone play under Watch.

### Reaching the server from outside the local network

```
npm run tunnel        # needs cloudflared (brew install cloudflared); the API must already be running
```

This prints an `https://….trycloudflare.com` address that forwards to the API on this computer, for opening the web app from another network. It is not needed for the phone app. Cloudflare's free quick tunnels come with no guarantee: a new hostname can take a minute to resolve, and at times is never published, in which case stop it and try again later. The address changes every time the tunnel starts, and anyone who has it can reach the sign-in page, so stop the tunnel (Ctrl-C) when you are done and consider turning off open registration in Settings → General first.

### API

All under `/api`. Browsers sign in with a cookie; other clients send `Authorization: Bearer <token>` from `/auth/login`. Errors are `{ "error": { "code", "message" } }`.

| | |
| --- | --- |
| Accounts | `POST /auth/register`, `/auth/login`, `/auth/logout`, `/auth/forgot`, `/auth/reset`, `/auth/password`; `GET`/`PATCH /auth/me` |
| Events | `GET /events`; admin `POST /admin/events`, `PATCH /admin/events/:id` |
| Upload footage | `POST /clips` with `{ id, eventId, sizeBytes, title?, fileName?, sha256? }` (the client chooses `id`; repeating it resumes) → `PUT /clips/:id/parts/:n` with raw bytes for each part → `POST /clips/:id/complete`. `GET /clips/:id/upload` shows which parts have arrived; `DELETE /clips/:id/upload` cancels |
| Clips | `GET /clips?scope=mine\|approved\|all` (`&eventId=` with `approved`), `GET /clips/:id`, `GET /clips/:id/media` (byte ranges), `GET /clips/:id/thumb`, `POST /clips/:id/withdraw` |
| Review | `GET /review/queue`, `POST /review/:id/decision` with `{ decision: approve\|reject\|hold, reason }` |
| Administration | `GET`/`POST /admin/users`, `PATCH /admin/users/:id`; `GET /admin/settings`, `PUT /admin/settings/general\|smtp\|inference`; `POST /admin/settings/smtp/test`, `/admin/inference/test`, `/admin/inference/models`; `GET /admin/audit` |

## Development

```
npm run check                   # typecheck and tests
npm run api:dev                 # API, restarting on change
npm run web                     # web app with hot reload at http://localhost:5173 (needs the API running)
npm run env:up                  # optional Docker services: mail catcher (SMTP 1025, inbox http://localhost:8025), Postgres, S3 storage
npm run spike:alignment         # Spike B results, about 90 seconds
npm run spike:switching:media   # Spike A test media, needs FFmpeg
npm run spike:switching         # Spike A results, about 20 minutes, needs Google Chrome
```

Requires Node 24 or later; TypeScript runs directly, with no build step outside the web and phone apps. Copy `.env.example` to `.env` for local settings. The component gallery is at `/#/gallery`.

| Path | Contents |
| --- | --- |
| `packages/timeline` | Event-clock intervals, edit lists, replay building |
| `packages/availability` | The single resolver for what footage may be used, by whom, for what |
| `packages/fixtures` | The "Static Bloom" test event from the prototype |
| `packages/ui` | Design tokens from the prototype |
| `apps/web` | Web app: sign in, My clips and upload, Watch, Review, administration |
| `apps/mobile` | iPhone app (Expo): sign in, events, record, resumable upload, My clips, Watch |
| `services/api` | API server: accounts, settings, events, resumable upload, processing, review |
| `infra` | Local development services |
| `spikes/alignment` | Spike B: audio alignment of phone clips, with results |
| `spikes/switching` | Spike A: angle switching in desktop Chrome, with results |
