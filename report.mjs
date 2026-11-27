import { createReadStream } from 'node:fs';
import { stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

function parseRequest(line) {
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    return null;
  }
  const { method, path, status, duration_ms: duration } = request ?? {};
  if (typeof method !== 'string' || !/^[A-Z]{1,16}$/.test(method) ||
      typeof path !== 'string' || !path.startsWith('/') || /[\r\n\t]/.test(path) ||
      !Number.isInteger(status) || status < 100 || status > 599 ||
      !Number.isFinite(duration) || duration < 0) return null;
  return { endpoint: method + ' ' + path.split('?')[0], status, duration };
}

export async function summarize(lines) {
  const endpoints = new Map();
  let total = 0;
  let skipped = 0;
  let serverErrors = 0;
  for await (const line of lines) {
    if (!line.trim()) continue;
    const request = parseRequest(line);
    if (!request) {
      skipped++;
      continue;
    }
    const { endpoint, status, duration } = request;
    const row = endpoints.get(endpoint) ?? {
      endpoint, count: 0, clientErrors: 0, serverErrors: 0, averageMs: 0, maxMs: 0,
    };
    row.count++;
    row.averageMs += (duration - row.averageMs) / row.count;
    row.maxMs = Math.max(row.maxMs, duration);
    if (status >= 500) {
      row.serverErrors++;
      serverErrors++;
    } else if (status >= 400) {
      row.clientErrors++;
    }
    endpoints.set(endpoint, row);
    total++;
  }
  const rows = [...endpoints.values()].sort(
    (a, b) => b.count - a.count || a.endpoint.localeCompare(b.endpoint)
  );
  return { total, skipped, serverErrors, rows };
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

export function renderReport({ total, skipped, serverErrors, rows }) {
  const rate = total ? (100 * serverErrors / total).toFixed(1) : '0.0';
  const results = rows.map(row =>
    '<tr><th scope="row">' + escapeHtml(row.endpoint) + '</th><td>' + row.count +
    '</td><td>' + row.clientErrors + '</td><td>' + row.serverErrors + '</td><td>' +
    row.averageMs.toFixed(1) + '</td><td>' + row.maxMs.toFixed(1) + '</td></tr>'
  ).join('\n');
  return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Request Log Report</title><style>' +
    'body{font:16px/1.5 system-ui,sans-serif;background:#f3f5fb;color:#1f2d48;max-width:900px;margin:3rem auto;padding:0 1rem}' +
    'h1{line-height:1.1}ul{display:flex;flex-wrap:wrap;gap:.75rem;padding:0;list-style:none}' +
    'li,section{background:#fff;border:1px solid #dbe1ed;border-radius:.7rem;padding:1rem}' +
    'section{overflow:auto}table{width:100%;border-collapse:collapse}th,td{padding:.6rem;text-align:left;border-bottom:1px solid #dbe1ed}' +
    'td{font-variant-numeric:tabular-nums}</style></head><body><main><h1>Request Log Report</h1>' +
    '<ul><li>Valid requests: ' + total + '</li><li>Server error rate: ' + rate +
    '%</li><li>Skipped lines: ' + skipped + '</li></ul><section><table>' +
    '<thead><tr><th scope="col">Endpoint</th><th scope="col">Requests</th><th scope="col">4xx</th>' +
    '<th scope="col">5xx</th><th scope="col">Avg ms</th><th scope="col">Max ms</th></tr></thead><tbody>' +
    (results || '<tr><td colspan="6">No valid requests.</td></tr>') +
    '</tbody></table></section></main></body></html>\n';
}

async function main([input, output = 'report.html', extra]) {
  if (!input || extra) throw new Error('Usage: node report.mjs <input.jsonl> [report.html]');
  const source = await stat(input);
  const target = await stat(output).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (resolve(input) === resolve(output) || (target && source.dev === target.dev && source.ino === target.ino)) {
    throw new Error('Use a different path for the report.');
  }
  if (!source.isFile()) throw new Error('Input must be a file.');
  const lines = createInterface({ input: createReadStream(input), crlfDelay: Infinity });
  const summary = await summarize(lines);
  await writeFile(output, renderReport(summary), { flag: 'wx' });
  console.log('Wrote ' + output + ' (' + summary.total + ' requests, ' + summary.skipped + ' skipped).');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.code === 'EEXIST' ? 'Report already exists. Choose a new output filename.' : error.message);
    process.exitCode = 1;
  });
}
