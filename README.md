# Email Manager Remote Runner API

## Run the service

Configure `.env` with:

```env
UNAME=your-username
PASS=your-password
PORT=3332
WORKERTAG=RP1
```

`UNAME`, `PASS`, and `WORKERTAG` are required. `PORT` defaults to `3000`. Start the service with:

```sh
npm run dev
```

The `dev` script restarts the service when files change.

## Authentication

`POST /auth` returns a bearer token. All endpoints except `POST /auth` require `Authorization: Bearer <token>`.
Every JSON response includes the configured `workerTag`.

## API endpoints

### `POST /auth`

Checks the configured username and password and returns a token valid for three days.

**Request**

```http
POST http://localhost:3332/auth
Content-Type: application/json
```

```json
{
  "uname": "your-username",
  "password": "your-password"
}
```

**Success response — `200 OK`**

```json
{
  "token": "returned-bearer-token",
  "expiresInSeconds": 259200,
  "workerTag": "RP1"
}
```

Missing fields return `400`; invalid credentials return `401`.

### `GET /status`

Returns the service health and worker information. Requires `Authorization: Bearer <token>`.

**Request**

```http
GET http://localhost:3332/status
Authorization: Bearer returned-bearer-token
```

**Success response — `200 OK`**

```json
{
  "status": "running",
  "workerTag": "worker-name",
  "time": "2026-12-14T08:00:00.000Z"
}
```

`workerTag` identifies the worker handling the request.

### `POST /sub-newsletters`

Starts a newsletter subscription job. It overwrites `sublistnewsletters/emails.txt` with the submitted email addresses and returns a job ID. The actual work runs in the background. Submit another job only after the current one finishes; concurrent submissions receive `409 Conflict`.

**Request**

```http
POST http://localhost:3332/sub-newsletters
Authorization: Bearer returned-bearer-token
Content-Type: application/json
```

```json
{
  "workertag": "RP1",
  "emails": [
    { "email": "person@example.com" },
    { "email": "another@example.com" }
  ],
  "newslettersPerEmail": 5,
  "emailsPerNewsletterGroup": 25,
  "concurrency": 3
}
```

- `emails`: array of records, each with a non-empty, single-line `email` string.
- `workertag`: must match this server's configured `WORKERTAG`, ignoring surrounding whitespace.
- `newslettersPerEmail`: integer from `1` through the number of registered newsletters.
- `emailsPerNewsletterGroup`: optional positive safe integer. Each consecutive group of this many unique email records is assigned to the next group of `newslettersPerEmail` newsletters in registry order. If a group reaches the end of the newsletter list, selection wraps to the beginning. If omitted, all email records use the first group, preserving the previous behavior.
- `concurrency`: positive integer specifying how many tasks run at once.

**Success response — `202 Accepted`**

```json
{
  "jobId": "4a61249765dc04619e0bb07d294fd649",
  "status": "queued",
  "statusUrl": "/status-newsletters/4a61249765dc04619e0bb07d294fd649",
  "workerTag": "RP1"
}
```

Invalid input returns `400`. A tag mismatch returns `403` and identifies this server's `workerTag`:

```json
{
  "error": "Worker tag mismatch. This server is configured for \"RP1\".",
  "workerTag": "RP1"
}
```

A running job returns `409` and its `jobId`. A file-write failure returns `500`.

### `GET /status-newsletters/:jobId`

Poll this endpoint using the `statusUrl` returned by `POST /sub-newsletters`. It returns overall progress, per-email progress, and results received so far.

**Request**

```http
GET http://localhost:3332/status-newsletters/4a61249765dc04619e0bb07d294fd649
Authorization: Bearer returned-bearer-token
```

**In-progress response — `200 OK`**

```json
{
  "jobId": "4a61249765dc04619e0bb07d294fd649",
  "workerTag": "RP1",
  "status": "running",
  "completed": 2,
  "total": 10,
  "emailRecords": [
    {
      "email": "person@example.com",
      "status": "in_progress",
      "completed": 2,
      "total": 5,
      "successCount": 1,
      "failedCount": 1,
      "cancelledCount": 0
    }
  ],
  "results": [
    {
      "email": "person@example.com",
      "status": "success",
      "message": "Subscription confirmed",
      "nameofnewsletter": "Example Newsletter"
    }
  ]
}
```

Overall job statuses: `queued`, `running`, `cancelling`, `completed`, `cancelled`, `failed`, `interrupted`. Email statuses: `pending`, `in_progress`, `success`, `failed`, `cancelled`. Once finished, the response also includes `result` with the final `success`, `failed`, and `cancelled` arrays. An unknown job ID returns `404`.

The latest saved job state is available from this endpoint after a service restart. Jobs that were still active at restart are marked `interrupted`; their saved progress and results remain available.

### `GET /newsletter-results`

Returns the saved job history, newest first. The JSON file `sublistnewsletters/newsletterJobLog.json` keeps the latest 100 jobs. Requires a bearer token.

**Request**

```http
GET http://localhost:3332/newsletter-results
Authorization: Bearer returned-bearer-token
```

**Response — `200 OK`**

```json
{
  "count": 1,
  "workerTag": "RP1",
  "jobs": [
    {
      "jobId": "4a61249765dc04619e0bb07d294fd649",
      "workerTag": "RP1",
      "status": "completed",
      "completed": 10,
      "total": 10,
      "emailRecords": [],
      "results": [],
      "result": {
        "success": [],
        "failed": [],
        "cancelled": []
      },
      "createdAt": "2026-12-14T08:00:00.000Z",
      "updatedAt": "2026-12-14T08:05:00.000Z"
    }
  ]
}
```

The log contains email addresses; protect the file as sensitive data.

### `GET /newsletter-results/:jobId`

Returns the saved snapshot for one job ID. Requires a bearer token; an unknown ID returns `404`.

**Request**

```http
GET http://localhost:3332/newsletter-results/4a61249765dc04619e0bb07d294fd649
Authorization: Bearer returned-bearer-token
```

### `POST /cancel-newsletters/:jobId`

Requests graceful cancellation for a subscription job. Tasks that have not started will be cancelled; tasks already in progress are allowed to finish. Poll `GET /status-newsletters/:jobId` until the job reaches a terminal status (`cancelled` or `completed` if all tasks were already in progress when cancellation was requested).

**Request**

```http
POST http://localhost:3332/cancel-newsletters/4a61249765dc04619e0bb07d294fd649
Authorization: Bearer returned-bearer-token
```

**Response — `202 Accepted`**

```json
{
  "jobId": "4a61249765dc04619e0bb07d294fd649",
  "status": "cancelling",
  "message": "Cancellation requested; currently running tasks will finish first",
  "workerTag": "RP1"
}
```

Unknown jobs return `404`. Requests for jobs already completed, failed, cancelled, or interrupted return `409 Conflict`.

Job snapshots and results are persisted to `sublistnewsletters/newsletterJobLog.json`; active jobs are not resumed after a restart.

### `POST /run`

Demo endpoint; it acknowledges a task but does not execute it. Requires `Authorization: Bearer <token>`.

**Request**

```http
POST http://localhost:3332/run
Authorization: Bearer returned-bearer-token
Content-Type: application/json
```

```json
{
  "task": "example task"
}
```

**Success response — `200 OK`**

```json
{
  "message": "Task received: example task",
  "workerTag": "RP1"
}
```
# subEmailManagerMicroServiceNewsLettersSub
