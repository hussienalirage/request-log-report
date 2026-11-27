import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderReport, summarize } from './report.mjs';

test('groups query variants, counts errors and skips invalid lines', async () => {
  const summary = await summarize([
    '{"method":"GET","path":"/items?offset=0","status":200,"duration_ms":10}',
    '{"method":"GET","path":"/items?offset=10","status":500,"duration_ms":30}',
    '{"method":"POST","path":"/items","status":400,"duration_ms":20}',
    '{"method":"GET","path":"/items","status":200,"duration_ms":-1}',
    'broken', '',
  ]);
  assert.equal(summary.total, 3);
  assert.equal(summary.skipped, 2);
  assert.equal(summary.serverErrors, 1);
  assert.deepEqual(summary.rows[0], {
    endpoint: 'GET /items', count: 2, clientErrors: 0, serverErrors: 1, averageMs: 20, maxMs: 30,
  });
  assert.equal(summary.rows[1].clientErrors, 1);
});

test('escapes endpoint text and handles empty logs', async () => {
  const summary = await summarize(['{"method":"GET","path":"/<script>","status":200,"duration_ms":5}']);
  assert.match(renderReport(summary), /&lt;script&gt;/);
  assert.doesNotMatch(renderReport(summary), /<script>/);
  assert.match(renderReport(await summarize([])), /No valid requests/);
});
