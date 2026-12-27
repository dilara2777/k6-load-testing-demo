# k6 Load Testing Demo

Performance and load testing with [Grafana k6](https://k6.io), written in JavaScript.
Part of my quality engineering portfolio, next to my Playwright framework and AI evaluation suites.

## Why p95, not average

Average response time lies. If 95 requests take 100ms and 5 take 3 seconds,
the average looks fine while real users wait. This project uses percentile
thresholds: p95 and p99 must stay under budget, error rate under 1%.

## The system under test

`server.js` is a tiny Node demo server with two endpoints:

- `GET /` light endpoint, 0-50ms simulated work on a timer. Timers do
  not block Node, so hundreds of concurrent requests cost almost
  nothing. There is no bottleneck to find here, which the first runs
  proved.
- `GET /heavy` endpoint with a real bottleneck: a simulated database
  connection pool. Only 10 queries run at once, each takes 100ms, the
  rest wait in a FIFO queue. Max throughput is about 100 req/s. Offer
  more than that and queueing delay grows instead of throughput.

## Test types

| Test | Load | Purpose |
| --- | --- | --- |
| Smoke | 1 VU, 30s | System works under minimal load |
| Load | 50 VUs, 5 min | Expected production-like load |
| Stress | up to 300 VUs | Push beyond expected load |
| Spike | 10 to 200 VUs suddenly | Surge handling and recovery |
| Breakpoint | 50 to 200 VUs on `/heavy` | Find where queueing breaks the p95 budget |

## Thresholds

- `http_req_failed: rate<0.01` less than 1% failed requests
- `http_req_duration: p(95)<500` 95% of requests under 500ms
- `http_req_duration: p(99)<1000` 99% of requests under 1s
- `checks: rate>0.99` over 99% of checks pass

A broken threshold fails the run with a non-zero exit code, which fails CI.
That is what makes it a test, not just a benchmark. In the breakpoint
test the p95 threshold is expected to fail at the top stages: the red
threshold is the finding, it marks where the latency budget breaks.

## Run

```bash
brew install k6

# Terminal 1: start the demo server
node server.js

# Terminal 2: run a test against it
k6 run tests/smoke.js
BASE_URL=http://localhost:3000 k6 run tests/load.js
k6 run tests/stress.js
k6 run tests/spike.js
k6 run tests/breakpoint.js
```

Only load test systems you own or have permission to test.

## CI

GitHub Actions runs the smoke test on every push and pull request
(`.github/workflows/smoke.yml`): it starts the demo server, then runs
k6 against it. Full load, stress, spike and breakpoint runs stay manual
or scheduled, because they take minutes and need a stable target
environment. The breakpoint test is expected to fail its latency
thresholds, so it does not belong in a green CI gate.

## Results

Local runs on December 27, 2026, against the demo server in this repo
(1s think time per virtual user).

| Test | Requests | Throughput | p95 | p99 | Errors | Checks |
| --- | --- | --- | --- | --- | --- | --- |
| Smoke, 1 VU, 30s | 30 | ~1 req/s | 46.94ms | - | 0% | 100% |
| Load, up to 50 VUs, 5 min | 11,743 | 39.1 req/s avg | 48.01ms | 50.22ms | 0% | 100% |
| Stress, up to 300 VUs, 8 min | 70,287 | 146.4 req/s avg | 47.61ms | - | 0% | 100% |
| Spike, 10 to 200 VUs, 2m10s | 14,243 | 109.4 req/s avg | 47.71ms | - | 0% | 100% |
| Breakpoint, 50 to 200 VUs on `/heavy`, 3 min | 13,960 | 77.2 req/s avg | 1.01s | 1.02s | 0% | 100% |

Reading the load result: p95 barely moved from smoke to load
(46.94ms to 48.01ms), so latency is dominated by the simulated work,
not by queueing. The system is not saturated at expected load and has
roughly 10x headroom against the 500ms p95 budget. Throughput is capped
by design: with 1s think time, 50 VUs can offer at most ~49 req/s during
the hold stage, and 39.1 req/s is the average over ramp-up and ramp-down.

Stress and spike did not break the light endpoint either: p95 stayed at
47.61ms up to 300 VUs and 47.71ms through a sudden 10-to-200 VU surge,
with zero errors. That is an honest result, not a failed test. The light
endpoint only waits on a timer, so it uses almost no CPU and has no
database or downstream bottleneck, and the closed load model (fixed VUs
plus think time) caps the offered load at roughly 294 req/s. There was
no queue, so there was nothing to recover from after the spike.

That is why the project now has the `/heavy` endpoint and the breakpoint
test: a limited connection pool is the kind of bottleneck real systems
actually hit. The breakpoint run found the knee exactly where the math
said it would be. The fastest request took 99.34ms, the 100ms service
time with no queue. As load passed the pool limit, throughput flattened
at about 100 req/s and latency absorbed the rest: median 410ms, p95
1.01s, p99 1.02s, max 1.02s. Both latency thresholds failed, while
errors stayed at 0% and checks at 100%. At 200 VUs each iteration took
about 2s (1s think time plus 1s response), and 200 / 2s = 100 req/s,
the pool cap. The lesson: latency breaks long before errors appear,
so a load test that only watches error rate would call this healthy.
