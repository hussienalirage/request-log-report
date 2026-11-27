# Request Log Report

A command-line tool that turns JSON Lines request logs into an HTML report. It counts requests and HTTP errors by endpoint and shows average and maximum response times.

## Run

Requires Node.js 24 or newer.

```sh
npm run demo
npm test
```

Open `report.html` in your browser. The sample has 8 valid requests, 1 skipped line and a 12.5% server error rate. For your own logs, run `node report.mjs input.jsonl my-report.html`. Choose a new filename for each run.

Each line should look like this.

```json
{"method":"GET","path":"/api/shifts?range=week","status":200,"duration_ms":24}
```

## How it works

The tool reads one line at a time and keeps a running summary for each HTTP method and path. It drops query strings when grouping endpoints and counts malformed lines separately. Memory usage grows with the number of distinct endpoints instead of the total number of requests. Paths with different IDs are counted separately.
