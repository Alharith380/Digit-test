# TeamBoard

A small Next.js App Router frontend for the TeamBoard NestJS and PostgreSQL API. Use it to manage project tasks, review attendance and record time against a task.

## Run locally

Use Node.js 22 and npm. Start and seed the sibling backend using its README. By default the API listens on port 3000 and the frontend uses port 3001.

```sh
cp .env.example .env.local
npm install
npm run dev
```

Open [TeamBoard](http://localhost:3001). Register an employee account or sign in with a seeded account.

| Demo account | Password | Workspace |
| --- | --- | --- |
| alex@teamboard.test | TeamboardDemo1 | Service desk |
| admin@teamboard.test | TeamboardDemo1 | Employee portal and team attendance |

New employees can clock in immediately. Use a seeded project owner to explore the task board and its time entries.

## Connect another API

Set `NEXT_PUBLIC_API_URL` in `.env.local` to the NestJS base URL reachable from the Next.js server. Include any API prefix that your deployment uses. The browser sends requests to the frontend's `/api` path and Next.js forwards them to that base URL. Restart the dev server after changing the value. For production, set it before building.

## Workspace

- **Projects** lists active owned projects with an Active/Archived toggle. Open a project to search and page through its tasks, create or edit a task, or move it one step between adjacent statuses (todo, in progress, done). Titles, priorities, statuses, estimates and assignees are saved through the API; the task table shows the assignee's email and initials avatar. Descriptions are saved in this browser. Owners can archive a project from its page; archived projects are read-only in the UI until unarchived.
- **Task time** opens from a task title. The detail panel shows approved, pending, estimated and remaining hours, plus manual time entries with status badges. A running timer can be started and stopped alongside manual entry; it persists in the browser per employee and task, and stopping it saves a new time entry. Project owners can approve or reject entries (rejection requires a reason); pending entries can be edited or deleted, editing a rejected entry resubmits it as pending, and approved entries are locked.
- **Project time** shows approved total hours with the employee breakdown, plus pending hours separately.
- **My Attendance** includes clock controls, date-range filters and a monthly summary with a selectable month. Empty projects, tasks, attendance tables and time-entry lists show a consistent empty-state message with a next step.
- **Team** lets administrators select a work date, review employee records and correct a clock-out with a required reason, including closing an open record. Corrected records show a Corrected badge with the original clock-out time and reason in both My Attendance and Team.

The fetch client attaches the signed-in user's bearer token. Zustand persists the session and selected attendance tab. UI primitives live in `components/ui`, with Tailwind styles and Radix dialogs, selects, tabs and notifications.

## Build and check

```sh
npm run typecheck
npm run build
npm start
```

The production server also listens on port 3001.
