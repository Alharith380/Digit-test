# TeamBoard

TeamBoard is an internal task board with employee attendance and task-level time tracking. The API uses NestJS 11, TypeScript, TypeORM and PostgreSQL 15.

## Run with Docker

Copy `.env.example` to `.env` and set `JWT_SECRET` and `DEMO_PASSWORD`, then run:

```sh
docker compose up
```

The first build installs dependencies. Once PostgreSQL is healthy, the app runs pending migrations, seeds the demo with `DEMO_PASSWORD` and listens at `http://localhost:3000`. Restarting preserves the data in the `teamboard-data` volume and tokens stay valid because `JWT_SECRET` is stable.

## Run in development

Use Node.js 22 or newer and a PostgreSQL database dedicated to this exercise. To run just the database in Docker and the API on the host:

```sh
cp .env.example .env
# set JWT_SECRET and DEMO_PASSWORD in .env
docker compose up -d --wait db
npm install
npm run seed
npm run start:dev
```

For an existing PostgreSQL server, create a database and set `DATABASE_URL` in `.env` before seeding. TypeORM applies migrations at startup instead of synchronizing the schema. Set `TZ` to the team's IANA timezone. Set `JWT_SECRET` to a random secret in `.env` to keep tokens valid across restarts; if it is left blank locally, a generated key is persisted in `.jwt-secret` (gitignored), and production refuses to start without `JWT_SECRET`.

## Database migrations

Schema changes live in `src/db/migrations` and `synchronize` is disabled. Pending migrations run automatically when the API or `npm run seed` starts, or explicitly with `npm run migration:run` (`npm run migration:revert` undoes the last one). The baseline migration is idempotent so databases created by the earlier `synchronize` setup upgrade in place without losing data, and a second migration adds `task.description`.

## Demo accounts

All three accounts use the `DEMO_PASSWORD` value from `.env` (there is no hardcoded demo password in the source).

| Email | Role | Project owned |
| --- | --- | --- |
| admin@teamboard.test | Admin | Employee portal |
| alex@teamboard.test | Employee | Service desk |
| sam@teamboard.test | Employee | — |

The seed creates 30 tasks, 60 attendance records and 80 time entries. Sign in, then send the returned `accessToken` as a bearer token. Tokens expire after eight hours. Registration accepts up to 5 attempts per email per 15 minutes and 60 requests per IP per hour. Login blocks an IP and account pair for 15 minutes after 5 failed attempts; further attempts return 429, and a successful login clears the failure count.

```sh
curl -s http://localhost:3000/auth/login -H 'Content-Type: application/json' \
  -d "{\"email\":\"alex@teamboard.test\",\"password\":\"$DEMO_PASSWORD\"}"
```

## API

| Method | Path | Input or result |
| --- | --- | --- |
| POST | /auth/register, /auth/login | JSON body with email and password. New accounts have the employee role. |
| GET | /users | List user accounts with id, email and role for task assignment. |
| GET, POST | /projects | List owned projects with task counts, or create one with a name. Pass archived=true for archived projects; archived=false or omitted returns active projects. |
| GET, PATCH, DELETE | /projects/:id | Read, rename or delete a project and its tasks. |
| POST | /projects/:id/archive, /projects/:id/unarchive | Archive or restore an owned project and return it with 200. |
| GET, POST | /tasks | List tasks in owned projects, or create a task with projectId and title. |
| GET, PATCH, DELETE | /tasks/:id | Read, edit or remove a task. Editable fields include title, description, status, priority, estimatedHours and assigneeId. |
| GET | /projects/:id/tasks | Query by page, limit, status and search. Returns items, total, page and limit. |
| POST | /attendance/clock-in, /attendance/clock-out | Record the current timestamp for the signed-in employee. |
| GET | /attendance/me | Personal records with optional from and to dates in YYYY-MM-DD format. |
| GET | /attendance/summary | Supply month as YYYY-MM for days worked, total hours and overtime. |
| GET | /attendance/team | Admin view for an optional date in YYYY-MM-DD format. Defaults to today. |
| POST | /attendance/:id/corrections | Admin-only clock-out correction with a required reason; closes open records too. Attendance lists include each record's corrections. |
| POST, GET | /tasks/:id/time-entries | Log startedAt, endedAt and an optional note, or list the task's entries. |
| PATCH, DELETE | /time-entries/:id | Change timestamps or note, or remove your own entry. Approved entries are locked. |
| POST | /time-entries/:id/approve, /time-entries/:id/reject | Project owner reviews an active entry with an optional approval note or required rejection note, and returns the updated entry. |
| GET | /tasks/:id/time-summary | Approved logged, pending, estimated and remaining hours, plus approved and pending counts. |
| GET | /projects/:id/time-summary | Approved project total and breakdowns by employee and calendar day, plus pending hours. |

Project ownership controls all writes. For reads, owners see their projects and every task in them, while an employee sees only projects containing at least one task assigned to them and only the tasks assigned to them (including task descriptions and their time entries, summaries, and time logging). Archived projects remain visible through the `?archived=true` filter and stay read-only. Project time summaries belong to the owner only. Time-entry timestamps use ISO 8601 with an explicit UTC offset or Z. Task priority accepts low, normal and high. Task lists default to 20 items per page and accept up to 100.

New tasks always start in `todo`. A task can stay in its current status or move one step between adjacent statuses (`todo` and `in_progress`, or `in_progress` and `done`), including returning to the previous status. Skipping a status in either direction, and creating a task as `in_progress` or `done`, return 409 Conflict. Unknown status values return 400.

Archived projects are read-only. Renaming or deleting the project, creating, editing or deleting its tasks, creating, editing, deleting, approving or rejecting its time entries return 409 Conflict; reads remain available. Unarchive the project first to make changes again. Archive and unarchive are owner-only and idempotent, and repeating archive preserves the original `archivedAt`. Invalid `archived` list values return 400.

Employee time entries start `pending`, while entries created by the project owner are `approved` automatically. Existing and seeded entries default to `approved`. Only the project owner can approve or reject an entry; other users receive 404, and missing or deleted entries also return 404. The owner can change the decision between `approved` and `rejected` while the project is active. Rejection requires a non-blank `reviewNote` (400 otherwise); the approval note is optional. Only approved, non-deleted entries count in task and project summaries and remaining hours. Pending, rejected and deleted entries are excluded from official totals, while pending hours and counts are returned separately for display. Employees can edit or delete pending and rejected entries; editing a rejected entry resubmits it as `pending` and clears the previous review fields. Approved entries cannot be edited or deleted by employees (409).

Attendance corrections only change `clockOut` and keep a separate audit row in `attendance_corrections` with the old value, new value, reason, admin id and timestamp. The attendance update and audit row are saved in one transaction with a row lock. A reason is required; corrections before `clockIn`, in the future, equal to the current `clockOut`, or overlapping another session of the same employee are rejected (400, or 409 for overlap). Non-admin users receive 403 and missing records 404. `GET /attendance/me` and `GET /attendance/team` include a `corrections` array per record.

## Test

With the seeded API running and `DEMO_PASSWORD` set in `.env` or the environment (matching the seeded accounts), use Node.js 22 or newer on the host:

```sh
npm test
```

The HTTP smoke tests create and remove a project and exercise a new employee's attendance flow. Each run leaves that employee and attendance record in the local database. Set `API_URL` to test a different API address. Run `npm run build` after installing dependencies to check the TypeScript build.
