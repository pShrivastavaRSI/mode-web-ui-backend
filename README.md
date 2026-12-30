# MODE load journey (React)

The three-gate load journey (Order intake, Pricing, Carrier offers), plus Loads Status, Create load and Health.
Everything on the frontend still runs through the DAO layer, so the app can switch between static JSON and live Databricks-backed reads without changing the screens.

## Run it

```bash
npm install
npm run dev
npm test
npm run build
```

## Where things live

| Folder | What it is | Knows about React? |
|---|---|---|
| `public/data/*.json` | Static rules, templates, sample loads, create-load sample, carrier recommendations, health | no |
| `src/dao/` | Data access layer: JSON mode, HTTP mode, hybrid mode | no |
| `src/domain/` | Business rules and view-model helpers | no |
| `src/hooks/AppContext.jsx` | Where React loads data and saves in-memory edits | yes |
| `src/components/` | UI screens and controls | yes |
| `api/` | Local FastAPI backend copied from the Databricks app | no |

## Data-source modes

- `json`: everything comes from `public/data/*.json`
- `hybrid`: live `loads`, `create-load-sample`, `carrier-recommendations`, and `health` come from the API; `rules` and `templates` stay on static JSON; saves stay in browser memory
- `http`: full API mode for when save endpoints exist later

## Live data (local)

1. Copy the frontend env file:

```bash
copy .env.example .env.local
```

2. Install and log in to the Databricks CLI with your own profile:

```bash
pip install databricks-cli
# or use the newer CLI: https://docs.databricks.com/dev-tools/cli/
databricks auth login --host https://<mode-workspace-url> --profile modeglobal
```

3. Start the local API:

```bash
cd api
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --port 8787 --reload
```

`api/.env.example` is set up for local development:
- deployed Databricks app: `USE_USER_TOKEN=true` and the Databricks proxy forwards the signed-in user's token
- local development: `USE_USER_TOKEN=false` and `app/db.py` uses your Databricks CLI login profile (`WorkspaceClient(profile=DATABRICKS_PROFILE)`)

4. Check the backend:

- `http://localhost:8787/api-health`
- `http://localhost:8787/docs`
- `http://localhost:8787/loads?limit=5`

5. Start the frontend in another terminal:

```bash
cd ..
npm run dev
```

With `VITE_DATA_SOURCE=hybrid` and `VITE_API_BASE_URL=` in `.env.local`, Vite proxies these API paths to the local FastAPI server:
- `/loads`
- `/create-load-sample`
- `/carrier-recommendations`
- `/health`
- `/api-health`

`/data/*` is not proxied. Rules and templates still come from Vite's static files.

## API notes

Backend endpoints available today:
- `GET /loads`
- `GET /create-load-sample`
- `GET /carrier-recommendations`
- `GET /health`
- `GET /api-health`

Not implemented yet:
- `GET /rules`
- `GET /templates`
- save endpoints for loads (`POST`, `PUT`, `DELETE`, reset persistence)

## Later: deploy

For a later Databricks app deployment:
1. build the frontend with `VITE_DATA_SOURCE=hybrid` and `VITE_API_BASE_URL=`
2. copy `dist/` into `api/static/`
3. deploy the `api/` folder as the Databricks App
