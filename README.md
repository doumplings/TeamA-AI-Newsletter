# AI Newsletter

AI news collection, classification, and subscriber delivery application.

- [Setup: database, API, worker and web app](docs/SETUP.md)
- [Pipeline worker: scheduler, classifier, dispatcher](docs/PIPELINE.md)
- [News collector and source configuration](docs/COLLECTOR.md)
- [Test real collection with Postman](docs/POSTMAN.md)
- `schema.sql`, `migrations/` and root `models.py`: canonical PostgreSQL pipeline schema
- `init_db.py`: creates the schema, applies the migrations, and adds default data, local or hosted
- `scheduler/`: the worker; runs the scrape, classify and dispatch cycles on their intervals
- `collector/`: RSS, API (including Bluesky), and permitted HTML collection; same-story check
- `classifier/`: importance score and level for each new item, and each subscriber's personal score
- `notifier/`: queues deliveries for subscribers, sends them, retries failures
- `api/` and `web/`: FastAPI and React subscriber application, with source administration
- `NewsDistribution/`: earlier standalone Discord adapter
- `run_tests.py`: runs every test suite with coverage; writes `reports/test-report.html`
- `scripts/demo_feed.py`: a news feed we control, to watch a story go through the pipeline live
- `scripts/go_public.py`: deploys the web app to Netlify, connected to the API on this computer

The API and the worker share one PostgreSQL database and one `.env` at the repo root.

```bash
cp .env.example .env            # set DATABASE_URL and SECRET_KEY
python init_db.py               # tables, migrations, default sources, scoring rules
python -m scheduler             # the worker
python -m uvicorn app.main:app --app-dir api --port 8000
cd web && npm install && npm run dev
```

Tests (the database suites need PostgreSQL through `PGHOST`, `PGPORT`, `PGUSER`):

```bash
python run_tests.py             # all suites, coverage, and reports/test-report.html
```
