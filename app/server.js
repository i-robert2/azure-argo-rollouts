'use strict';

// Demo app for Argo Rollouts progressive delivery.
//  GET /         -> increments http_requests_total{code} and returns VERSION.
//                   If BAD=true, returns 500 (so the canary fails analysis).
//  GET /healthz  -> always 200 (a bad version stays Ready and DOES receive
//                   canary traffic, so the metric analysis catches it — that is
//                   the whole point; readiness must not mask the bad response).
//  GET /metrics  -> Prometheus metrics (not counted).

const http = require('http');
const client = require('prom-client');

const VERSION = process.env.VERSION || 'v1';
const BAD = process.env.BAD === 'true';
const PORT = parseInt(process.env.PORT || '8080', 10);

const register = new client.Registry();
client.collectDefaultMetrics({ register });
const httpRequests = new client.Counter({
  name: 'http_requests_total',
  help: 'Total app requests by status code',
  labelNames: ['code'],
  registers: [register],
});

const server = http.createServer(async (req, res) => {
  if (req.url === '/metrics') {
    res.setHeader('Content-Type', register.contentType);
    return res.end(await register.metrics());
  }
  if (req.url === '/healthz') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ status: 'ok', version: VERSION }));
  }
  // Application route.
  const code = BAD ? 500 : 200;
  httpRequests.inc({ code: String(code) });
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ version: VERSION, healthy: !BAD }));
});

server.listen(PORT, () => console.log(`rollouts-demo ${VERSION} bad=${BAD} on ${PORT}`));
