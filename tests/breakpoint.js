import http from 'k6/http';
import { check, sleep } from 'k6';

// Breaking-point test against the /heavy endpoint.
//
// /heavy is limited by a simulated connection pool: 10 concurrent
// queries x 100ms each, so max throughput is about 100 req/s.
// With 1s think time, offered load is roughly VUs / (1s + response time).
// Up to about 100 VUs the pool keeps up and response time stays near
// 100ms. Beyond that, requests queue: throughput stops growing and
// p95 climbs instead. That knee is the breaking point.
//
// The thresholds below are expected to FAIL at the top stages.
// A red threshold here is the finding, not a mistake: it marks the
// load level where the system stops meeting its latency budget.
export const options = {
  stages: [
    { duration: '20s', target: 50 }, // ramp up
    { duration: '20s', target: 50 }, // hold: pool should keep up
    { duration: '20s', target: 100 },
    { duration: '20s', target: 100 }, // hold: near the pool limit
    { duration: '20s', target: 150 },
    { duration: '20s', target: 150 }, // hold: queueing should appear
    { duration: '20s', target: 200 },
    { duration: '20s', target: 200 }, // hold: p95 should break budget
    { duration: '20s', target: 0 }, // ramp down, watch recovery
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'], // less than 1% errors
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    checks: ['rate>0.99'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

export default function () {
  const res = http.get(`${BASE_URL}/heavy`);
  check(res, {
    'status is 200': (r) => r.status === 200,
  });
  sleep(1); // think time
}
