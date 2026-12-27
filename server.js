const http = require('http');

// Tiny demo server for load testing practice.
//
// GET /       light endpoint: 0-50ms simulated work on a timer.
//             Timers do not block Node, so hundreds of concurrent
//             requests cost almost nothing. No bottleneck here.
//
// GET /heavy  endpoint with a real bottleneck: a simulated database
//             connection pool. Only POOL_SIZE queries run at once,
//             each takes SERVICE_MS, the rest wait in a FIFO queue.
//             Max throughput is POOL_SIZE / SERVICE_MS = 100 req/s.
//             Offer more than that and queueing delay grows, which
//             is exactly what a breaking-point test should reveal.
const POOL_SIZE = 10;
const SERVICE_MS = 100;

let active = 0;
const queue = [];

function pumpQueue() {
  while (active < POOL_SIZE && queue.length > 0) {
    const job = queue.shift();
    active += 1;
    setTimeout(() => {
      active -= 1;
      job();
      pumpQueue();
    }, SERVICE_MS);
  }
}

const server = http.createServer((req, res) => {
  if (req.url === '/heavy') {
    const queuedAt = Date.now();
    queue.push(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          endpoint: 'heavy',
          queueWaitMs: Date.now() - queuedAt - SERVICE_MS,
          time: Date.now(),
        })
      );
    });
    pumpQueue();
    return;
  }

  const delay = Math.random() * 50; // 0-50ms simulated work
  setTimeout(() => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', endpoint: 'light', path: req.url, time: Date.now() }));
  }, delay);
});

server.listen(3000, () => {
  console.log('Demo server listening on http://localhost:3000');
  console.log('  GET /       light endpoint, no bottleneck');
  console.log('  GET /heavy  pool of 10 x 100ms, max ~100 req/s, then queueing');
});
