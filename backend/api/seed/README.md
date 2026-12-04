# Demo data

`demo_seed.json` holds 15 users, 5 teams and 28 tasks. Task titles and
descriptions are end-to-end encrypted (made with the app's own crypto), so
the server and this file only have ciphertext. Log in from the app to read them.

Every user's password is `DemoPass123!`; emails are `<name>@example.com`.

| User | Teams (role: 1 owner, 2 team lead, 3–6 member 1–4) | Good for showing |
| --- | --- | --- |
| alice | Platform (1), Design (3) | Owner of most Platform tasks; the TLS task's branching chain |
| bob | Platform (2), QA Squad (1), Security (3) | Hands a task to a whole group (QA Squad) |
| carol | Platform (3), QA Squad (2), Design (4) | Kept a task, then passed it on; a private task |
| dave | Platform (3), QA Squad (3), Security (1) | Security owner; a task at the 3/3 delegation limit |
| erin | Platform (4), Design (1) | Design owner; a task waiting for her review |
| frank | Platform (4), Mobile (3) | Finished a task he kept for himself |
| grace | Mobile (1) | Mobile owner; a completed chain |
| heidi | Mobile (4) | End of a 2-delegation chain |
| ivan | Design (2), Mobile (5) | Branches a task to two people at once |
| judy | Design (3), Mobile (3) | Completed a task handed to her |
| kevin | Security (2) | Created a task, kept it, then branched it |
| laura | Platform (3), Security (3) | In many chains; an overdue task she created |
| mike | Platform (6), QA Squad (5), Security (4) | Lowest role: the end of most chains, many notifications |
| nina | Mobile (2) | Mobile team lead |
| oscar | none | A new user in no team yet: add them to one |

What the tasks cover:

- **Every status, priority and date:** to do, in progress, in review and done;
  overdue, due today, this week and in a few weeks (for the calendar).
- **Chain shapes:** kept by the creator; one assignee; several assignees at once;
  linear chains of 1, 2 and 3 delegations; branching hand-offs (one person to two);
  a hand-off to a group (QA Squad), then a group member passing their slot on.
- **Rules:** a task at the 3/3 limit; every hand-off goes to the same role or a lower
  one, and nobody gets a task twice (the generator refuses a story that breaks them).
- **Notifications:** assigned, review requested and completed (everyone in a finished
  chain is told). Ones from the last 36 hours are unread.
- **Task log:** created, assigned, delegated, started, updated, review requested and
  completed events, with realistic times so the history chain reads like a real story.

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

Running it twice does nothing the second time. To replace what's there,
`seed_demo --reset` empties the WHOLE database (every user, task and log, not
only the demo ones) and loads the demo data again:

```sh
docker compose exec backend python manage.py seed_demo --reset
```

Task dates and event times are counted from the moment you seed. After a reset,
log out of the app and back in: the old session belongs to the old database.

## Change it

Edit the story in `generate_demo_seed.mjs`, then from the repo root (after
`npm install` in `nuclearMushroom/`):

```sh
node backend/api/seed/generate_demo_seed.mjs
```

Every run creates new keys. Commit the new `demo_seed.json`.
