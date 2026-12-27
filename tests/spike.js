import http from 'k6/http';
import { check, sleep } from 'k6';

// Spike test: sudden traffic surge, then recovery.
export const options = {
  stages: [
    { duration: '10s', target: 10 }, // baseline
    { duration: '10s', target: 200 }, // spike
    { duration: '1m', target: 200 }, // hold the spike
    { duration: '10s', target: 10 }, // drop back
    { duration: '30s', target: 10 }, // recovery check
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<1000'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

export default function () {
  const res = http.get(`${BASE_URL}/`);
  check(res, {
    'status is 200': (r) => r.status === 200,
  });
  sleep(1);
}
