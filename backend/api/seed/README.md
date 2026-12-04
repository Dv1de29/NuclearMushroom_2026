# Demo data

`demo_seed.json` holds 5 users, 3 teams and 7 tasks. Task titles and
descriptions are end-to-end encrypted (made with the app's own crypto), so
the server and this file only have ciphertext. Log in from the app to read them.

| Email | Password |
| --- | --- |
| alice@example.com, bob@example.com, carol@example.com, dave@example.com, erin@example.com | `DemoPass123!` |

It covers the delegation rules: a branching chain through a group
(alice → bob → QA Squad: carol and dave, then carol → erin), a task at the
3-delegation limit, a completed task with notifications for everyone in its
chain, an overdue task and a private one.

## Load it

Without Docker (macOS/Linux, needs [uv](https://docs.astral.sh/uv/)):

```sh
cd backend
uv sync
uv run python manage.py migrate
uv run python manage.py seed_demo
uv run python manage.py runserver
```

The database is `backend/data/db.sqlite3`. With Docker:

```sh
docker compose exec backend python manage.py seed_demo
```

Running it twice does nothing the second time. To start over, delete the
database file (without Docker) and run `migrate` and `seed_demo` again.
Task dates are counted from the day you seed.

## Change it

Edit the story in `generate_demo_seed.mjs`, then from the repo root (after
`npm install` in `nuclearMushroom/`):

```sh
node backend/api/seed/generate_demo_seed.mjs
```

Every run creates new keys. Commit the new `demo_seed.json`.
