# Implement the household task manager MVP

## Summary

Build the MVP described in `docs/mvp-implementation-plan.md` as one Node.js 24 application using TypeScript, Express, EJS, PostgreSQL, `pg`, Better Auth, and SMTP. Deliver a reproducible local Docker Compose demo. The acceptance flow is two people joining a household, creating and ranking tasks, taking ownership, completing a task, and reopening it.

## Application and data

- **Foundation.** Set up an npm project with a lockfile and commands for development, build, migrations, tests, and start. Use Docker Compose for the app, PostgreSQL with a persistent volume, and Mailpit. Apply versioned Better Auth migrations before domain migrations. Document the fresh checkout workflow and provide an example environment file without credentials.
- **Accounts and pages.** Use the HTML routes in `docs/architecture.md`. EJS renders responsive pages and validation errors. Successful form submissions redirect with HTTP 303. Better Auth handles registration, login, logout, and password reset. Use HTTP-only session cookies, secure cookies under HTTPS, and CSRF protection for state-changing forms. Check membership server-side on every household and task request.
- **Households and invitations.** The creator becomes an admin. Admins can rename or delete the household and send invitations. Store invitation token hashes, expire invitations after seven days, and allow each invitation to be accepted once by the matching signed-in email address. A user can join one active household. When the last admin leaves, promote the longest-serving remaining member, breaking ties by user ID. If nobody remains, archive the household. Release the departing member’s open tasks in the same transaction.
- **Tasks and lists.** Members can create, edit, claim, assign, complete, and reopen tasks. The creator or an admin can delete a task. Validate a nonblank title, positive whole minutes, exertion from 1 to 5, and an optional calendar due date. Use `OPEN` and `DONE`. Assignment leaves the task `OPEN`, completion sets `DONE` and records its timestamp, and reopening resets it to `OPEN` and clears that timestamp. Only unassigned open tasks can be claimed, and a concurrent claim returns a conflict to the second claimant. The household list supports status and assignee filters. The personal list shows tasks assigned to the signed-in user.
- **Deletion and consistency.** Soft-delete tasks and households, hide them immediately from normal reads, and retain their records for at least one year. Keep completed tasks visible through the status filter. Use PostgreSQL constraints for membership and references. Serialize household mutations that affect membership or task assignees so an assignment cannot race with a member leaving.

## Priority and points

Use a pure TypeScript function with an injected UTC calendar date. Store due dates as calendar dates and timestamps in UTC. Display dates and priority reasons in German.

- Add **30** for important and **20** for urgent. Add one deadline weight: **50** if overdue, **40** if due today, **30** if due tomorrow, **15** if due in two to seven days, and **0** otherwise. Add **5** for tasks estimated at up to 30 minutes. Return a reason for each score contribution and label tasks with no due date.
- Calculate task points as `ceil(effortMinutes / 15) × exertion`. Derive the time categories from the entered minutes: up to 30, 31–60, and over 60.
- Default the list to open tasks sorted by score descending, due date ascending with missing dates last, creation time ascending, then task ID. Recompute on each list request. An idle tab updates the next time it makes a request.

## Verification and delivery

- Unit-test score and points boundaries, date rollover, missing deadlines, and tie-breaking. Run PostgreSQL integration tests for unauthorized access, expired and reused invitations, email mismatch, concurrent claims, admin succession, task release on departure, and retention after deletion.
- Run the full two-account flow with a fresh Compose database and Mailpit, including password reset. Check it at desktop and mobile widths. Restart the stack to verify persistence and restore a database dump into a fresh database.
- Measure local server response times with 10 concurrent users across seeded households with 100 tasks each. Record the request mix and results for list reads, task writes, login, password reset requests, and invitations. Report whether 99% of measured requests are under 100 ms and record any misses.
- Update the README and architecture docs with the confirmed rules, startup instructions, and demo steps. Provide hosting instructions for HTTPS, PostgreSQL, and real SMTP. Local Compose is the deployment target for this implementation.
