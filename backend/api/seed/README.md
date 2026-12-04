# Demo data

`demo_seed.json` holds 18 users, 5 teams and 30 tasks. Task titles and
descriptions are end-to-end encrypted (made with the app's own crypto), so
the server and this file only have ciphertext. Log in from the app to read them.

Every user's password is `DemoPass123!`; emails are `<name>@example.com`.
All are standard users (`role=user`) with their keys already set. For an admin
account, run `seed_admin`.

Each user is in one team. `rank` is seniority (1 = most senior): a task can only
be delegated to someone with a bigger rank number, so chains always go down.

| Team (owner first) | Members and ranks | Good for showing |
| --- | --- | --- |
| Platform | alice 1, bob 4, laura 7, frank 10, mike 14 | The TLS task (handed to the QA Squad group); a task at the 3/3 limit; branches |
| Security | dave 2, kevin 5, heidi 11 | A task handed to the Design team as a group, then passed back to heidi |
| Design | erin 3, ivan 8, judy 13 | A task waiting for review; a private task |
| Mobile | grace 3, nina 8, victor 12 | A task the QA Squad did as a group; a one-person chain |
| QA Squad | carol 6, peggy 12, sybil 15 | Receives group hand-offs from other teams |
| (none) | oscar 16 | A user in no team yet: add him to one as an admin |

What the tasks cover:

- **Every status, priority and date:** to do, in progress, in review and done;
  overdue, due today, this week and in a few weeks (for the calendar).
- **Chain shapes:** kept by the creator; one assignee; several assignees at once;
  linear chains of 1, 2 and 3 delegations; branching hand-offs (one person to two);
  hand-offs to another team as a group, then a group member passing their slot on.
- **Rules:** a task at the 3/3 limit; every hand-off goes to a bigger rank number,
  people are picked from the task's team, and nobody gets a task twice. The
  generator refuses a story that breaks a rule, and `api/test_seed.py` checks them.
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
