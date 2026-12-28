# API documentation

## Goal

A person with no account and no prior knowledge of the API can read how every endpoint works and try it in the browser. The description stays true to the API as endpoints change.

## Behavior

The feature is done when:

### Page

- `/docs` shows the API description in Swagger UI to anyone, without login.
- `/docs/openapi.yaml` returns the description, the content of `docs/openapi.yaml`, to anyone, without login.
- The login example is filled in with the demo user from `README.md`.
- After a login from the page, requests sent from the page to `/media` work with that user's list. Registration and login as another user work too.
- `README.md` links to `/docs`.
- The page does not send the description to the online Swagger validator.

### Description

- It covers every `/auth` and `/media` endpoint.
- It states what the API does today, including the rules that `PRD.md` lists as not confirmed. Those rules carry no "not confirmed" mark; the open questions about them stay in `PRD.md`.
- It is in English.
- The introduction says that requests from the page are real and change the data of the logged-in user.
- The introduction says to log in with `POST /auth/login` or `POST /auth/register`, and that the "Authorize" button of Swagger UI has no effect on the page.
- The introduction describes the unexpected server error (500) once, for all endpoints.
- Every endpoint that takes a request body describes the 400 response for malformed JSON.
- The login endpoint says briefly that the demo user exists only after the demo data is loaded, that `README.md` explains how to load it, and that the reader can register their own user instead. It does not show the load command, because that command erases `dev.db`.
- `DELETE /media/{id}` says that deletion is immediate and permanent.

### Staying in sync

- `npm test` fails when an endpoint exists in the code but not in the description, or the reverse. It finds new groups of endpoints, such as `/stats`, without a manual change to the check.
- `npm test` fails when a real response has a status code or fields that differ from the description. This includes the 400 for malformed JSON.
- `npm test` fails when the input rules in the description differ from the code: required and optional fields, limits, allowed values and defaults, for request bodies and for query and path parameters.
- `CLAUDE.md` has a rule: when an endpoint changes, update `docs/openapi.yaml` together with the code.

## Edge cases

- **Not logged in:** the page opens, but private endpoints still require login when called from it.
- **Real data:** requests from the page are real. A `DELETE` permanently removes the item from `dev.db`.
- **Unknown query parameters:** the description of `GET /media` says that they are ignored, so `GET /media?type=book` returns the unfiltered list.
- **The documentation's own addresses:** `/docs` and `/docs/openapi.yaml` are not in the description, and the endpoint check skips them.
- **Demo data not loaded:** login with the example returns 401.
- **Project in a dot folder:** the documentation also works when a folder in the project path starts with a dot, such as `.claude/worktrees/x`.
- **What `npm test` does not detect:** a new status code in an existing endpoint until a request that causes it is added to the test, outdated explanatory text, rules that a schema does not express (such as "only completed items have a rating") and the 500 response. The `CLAUDE.md` rule covers them.

## Out of scope

- Changes to API behavior: filters, sorting, responses, error messages, rejection of unknown query parameters.
- Generating the description from code, or client libraries from the description.
- API versions, such as `/v1`.
- A custom design for the Swagger UI page.
- Protection against data changes made from the page, such as an extra confirmation.
- Describing the 413 (body too large) and 415 (unsupported encoding) responses.
- Access to the documentation after a deployment. Decide it together with the deployment, which is an open question in `PRD.md`.

## Open questions

None.
