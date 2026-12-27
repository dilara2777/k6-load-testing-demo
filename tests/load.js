import http from 'k6/http';
import { check, sleep } from 'k6';

// Load test: expected production-like load, 50 virtual users.
export const options = {
  stages: [
    { duration: '1m', target: 50 }, // ramp up
    { duration: '3m', target: 50 }, // hold
    { duration: '1m', target: 0 }, // ramp down
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'], // less than 1% errors
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    checks: ['rate>0.99'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

export default function () {
  const res = http.get(`${BASE_URL}/`);
  check(res, {
    'status is 200': (r) => r.status === 200,
  });
  sleep(1); // think time
}
