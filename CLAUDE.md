# CLAUDE.md

REST API for personal media lists: Express 5, Prisma 7 on SQLite, Zod 4. Node runs the `.ts` files directly, with no build step. The project runs only locally.

## Docs

- `PRD.md`: product behavior, business rules and open questions. Read it before you add or change a feature, a validation rule, or anything about statuses, ratings, completion dates, deletion or access. If the task depends on an open question there, ask the user.
- `ROADMAP.md`: read it when you choose, plan or finish a task.
- `docs/openapi.yaml`: the OpenAPI description, shown at `/docs`. When an endpoint changes, update it together with the code.
- `specs/`: one specification per feature. Read the feature's file before you plan, implement, test or change that feature.

## Checks

Run all four after a code change:

- `npm test`: Vitest and Supertest. Deletes and recreates `test.db`; `dev.db` is not touched. Run one test process at a time, because all runs share `test.db`.
- `npm run typecheck`
- `npm run lint`
- `npm run format:check`: also covers Markdown files.

## Reuse before you write new code

Each feature folder (`src/auth/`, `src/media/`) is split into router, controller, service and schema. Tests sit next to the code.

### Helpers

- `validate({ body, query, params })` in `src/middleware/validate.ts`: every route that takes input. Parsed `body` replaces `req.body`; parsed `query` and `params` go to `res.locals.query` and `res.locals.params`, so read them there.
- `authenticate` in `src/middleware/authenticate.ts`: every private route. `mediaRouter` already applies it to all `/media` routes.
- `getAuthUser(res)` in the same file: the logged-in user in a controller.
- `readSessionToken`, `setSessionCookie`, `clearSessionCookie` in the same file: all session cookie access.
- `hashToken` in `src/helpers/hash-token.ts`: the database stores only the hash of a session token.
- `applyCompletionRule(current, changes, now)` in `src/media/completion-rule.ts`: the only place that computes `status`, `rating` and `completedAt`. Pass `null` as `current` for a new item.
- `getById(userId, id)` in `src/media/media.service.ts`: loads an item of its owner or throws 404. Every media query filters by `userId`.
- `mediaSelect` in the same file (not exported): the fields that the API returns for an item.
- `prisma` (`src/db/prisma.ts`), `env` (`src/config/env.ts`), `logger` (`src/logger.ts`): shared instances. Add new environment variables to `envSchema` and `.env.example`.

### Schemas

- `src/media/media.schema.ts`: `mediaTypeSchema`, `mediaStatusSchema`, `ratingSchema`, `createMediaSchema`, `updateMediaSchema`, `listMediaQuerySchema`, `mediaIdParamsSchema`. `titleSchema` is there too, not exported.
- `src/auth/auth.schema.ts`: `registerSchema`, `loginSchema`. `emailSchema` is there too, not exported; it lowercases the email.
- Use the exported `z.infer` types (`CreateMediaInput`, `ListMediaQuery` and others) for inputs.

### Errors

Throw, and let `src/middleware/error-handler.ts` write the response:

- `createError(status, message)` from `http-errors` for HTTP errors.
- `ZodError` with a `path` for a business rule on a field; the client gets 400 with `errors.<field>`. See `applyCompletionRule`.
- Prisma `P2002` (unique) and `P2025` (not found) are translated in the services to 409 and 404.

## Gotchas

- Relative imports need the `.ts` extension. Type-only imports need `import type`. TypeScript syntax that needs compilation, such as `enum` and parameter properties, does not work.
- `generated/prisma` is ignored by git and required by the source. If imports from it fail, run `npm run setup`.
- `npm run db:reset` erases `dev.db`. Prisma blocks it for AI agents until the user gives explicit consent in reply to a direct question.
- Every `PATCH /media/:id` writes `status`, `rating` and `completedAt`, even for a title change. The read and the write are not in a transaction, so concurrent updates can overwrite each other.
- The database does not enforce the rating range, the title length, the enum values or the link between rating and status. Code that writes through Prisma directly must keep these rules itself.
- `prisma/seed.ts` bypasses the Zod schemas and has its own copy of the completion rule. Update it when the rule changes.
- The default status `planned` is set in three places: `createMediaSchema`, `applyCompletionRule` and `prisma/schema.prisma`.
- Unknown body fields give 400, but unknown query parameters are ignored: `GET /media?type=book` returns the unfiltered list.
- Use npm 11. npm 12 blocks the install script of `better-sqlite3`, so the database driver does not load. npm 10.5.2 removes the `libc` fields from `package-lock.json`.
