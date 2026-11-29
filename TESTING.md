# Testing the Food Trucks API

**Mugdha Kulkarni**

## Summary

I tested the API from the outside, the way a real client would use it, with Playwright and TypeScript. The suite has **44 tests that pass** and **13 known-bug tests** that fail on purpose, one or more for each problem I found.

The most important finding is that `nearestFoodTrucks`, the main feature, often returns the wrong trucks. Across 1,681 points in San Francisco, it gets the order wrong about 76% of the time and returns a different set of trucks about half the time (BUG-002). It also answers requests that have no coordinates at all instead of rejecting them (BUG-001). All nine findings are written up in [FINDINGS.md](FINDINGS.md).

## How I approached it

1. **Ran the app and read the code.** I went through the controller, the model, the data loader and the Dockerfile, then tried each endpoint in Swagger with normal and odd inputs.
2. **Looked at the data.** 488 permits, five different statuses, 33 rows with no location, 14 with no facility type. Real data tells you which edge cases actually happen.
3. **Asked what would hurt a user most.** For a "find me a food truck" service, the worst failure is a wrong answer that looks right. If the app crashes, someone notices and reports it. If it sends you to the wrong truck, or to a truck whose permit expired, nobody notices. So I put most of my effort on the nearest endpoint and on status filtering.
4. **Wrote tests in that order**, highest risk first, and kept each test focused on one behavior.

## Risk ranking

| # | Risk | Impact | How I covered it |
| --- | --- | --- | --- |
| 1 | Nearest returns the wrong trucks | High: user goes to the wrong place | Exact answers on designed data, plus comparison with the real CSV |
| 2 | Inactive trucks shown as available | High: wasted trip | Status filter tests on every endpoint, including upper and lower case |
| 3 | Data loaded incorrectly | High: every answer silently wrong | Counts and a known record checked against the CSV itself |
| 4 | Bad input accepted or crashing the app | Medium | Missing, non-numeric, out-of-range, very long and special-character inputs |
| 5 | Response format changes and breaks clients | Medium | Field names and types, content type, error format, OpenAPI document |
| 6 | Slow or unstable under load | Medium | Response time budget and a concurrency check |
| 7 | Unsafe deployment settings | Medium | Check that the container doesn't expose Swagger |

## Why this strategy is worth it for the business

- **It finds the bugs that cost trust, not just the ones that crash.** A crash gets reported within a day. A "nearest" answer that is quietly wrong half the time can run for months while users stop trusting the product. Ranking by "how bad and how hard to notice" puts testing effort where silent failures live.
- **It turns a finding into a decision.** "The distance math is wrong" is easy to put off. "Users get a different set of trucks at 50% of locations" is something a team can prioritize against other work.
- **It keeps the pipeline trustworthy.** Known bugs are tracked as tests but don't break the build, so a red build always means something new broke. Engineers don't learn to ignore failures, and releases aren't blocked by noise.
- **It's cheap to run and cheap to keep.** The suite runs in seconds on every pull request, without browsers or shared environments. Expected answers for real data come from the source file, so a data refresh doesn't mean rewriting tests.
- **It scales to the team.** The client, helpers and "how to add a test" steps let any engineer add coverage for their own change, so quality doesn't depend on one person.
- **Each known-bug test is a ready-made acceptance check.** When a fix lands, the matching test turns green and moves into the regular gate, which proves the fix and guards against regressions.

## Two test environments

I run the same Docker image twice, without changing any app code:

| Environment | Port | Data | What it's for |
| --- | --- | --- | --- |
| designed-data | 5001 | 18 trucks I wrote myself (`tests/api-tests/data/csv`) | Exact answers. I know which five trucks are nearest and in what order, because I placed them there |
| real-data | 5000 | The real 488-row CSV | Checking the real import and real answers |

The app loads whatever is in its `csv` folder at startup, so for the designed environment I mount my own CSV into the container with Docker (`-v`). Each container starts with a fresh database, so results are always the same.

**Why both?** Real data alone can't prove the logic exactly, because you don't know the right answer without working it out, and it doesn't have the edge cases you need. Designed data alone can't prove the real import works. Each row in my dataset is there for a reason: five approved trucks at known distances, closer trucks that aren't approved, a sixth truck to check the limit of five, a truck with no location, missing names and addresses, special characters like Café, Joe's and &, and two trucks placed so that flat math and real distance disagree on which is closer.

For the real data, the tests read the same CSV the app loads and work out the correct answer themselves, using real geographic distance. If the API and that calculation disagree, the API is wrong.

## What's in the suite

| File | Tests | What it covers |
| --- | --- | --- |
| `specs/designed/nearest.spec.ts` | 9 | Five nearest approved trucks in order, non-approved trucks excluded, limit of five, sorted by real distance, each status, unknown status, non-numeric input |
| `specs/designed/search-by-name.spec.ts` | 15 | Partial and case-insensitive matching, status filter, special characters, injection-style input, very long input, no match, missing name |
| `specs/designed/search-by-street.spec.ts` | 5 | Partial and case-insensitive matching, full address, no match, missing street |
| `specs/designed/contract.spec.ts` | 5 | Response shape and types for every endpoint, error format, OpenAPI document |
| `specs/real/real-data.spec.ts` | 8 | Name, status and street results match the CSV; a known record imported field by field; nearest from Union Square stays inside SF |
| `specs/real/nonfunctional.spec.ts` | 2 | p95 response time under 500 ms per endpoint; 50 requests at once all succeed |
| **Total** | **44** | Plus **13** known-bug tests spread across these files |

`support/api.ts` holds a small client so the tests read like behavior instead of URLs, plus a distance function and a field and type check. `support/oracle.ts` reads the real CSV and works out the correct nearest trucks.

## Known bugs as tests

For each bug, I wrote a test that expects the **correct** behavior and tagged it `@known-bug`. These are left out of the normal run, so a failing build always means something new broke. They run separately (`npm run test:known-bugs`) and in a nightly CI job. When a bug is fixed, its test starts passing and the tag can come off.

I didn't want to write tests that treat the current, wrong behavior as correct. That would lock the bugs in.

## Assumptions and open questions

The README doesn't define expected behavior, so I made these assumptions. In a real team I'd confirm them before treating anything as a bug.

- **"Nearest" means real distance on the ground.** The current code doesn't do that.
- **A missing or impossible coordinate should be an error,** not a silent default.
- **Status values should be case-insensitive,** like names are.
- **Searching by street should be able to hide inactive permits,** like the other endpoints.
- **Which statuses mean a truck can operate?** I treated APPROVED as active. ISSUED (2 rows) is unclear to me.
- **Should results be paged,** and is there a maximum page size?

## How to run it

You need Docker and Node 20 or newer.

```bash
# from the repo root
docker build -t foodtrucksapi .
docker run -d --name foodtrucks-real -p 5000:5000 foodtrucksapi
docker run -d --name foodtrucks-designed -p 5001:5000 \
  -v "$(pwd)/tests/api-tests/data/csv:/app/csv" foodtrucksapi

cd tests/api-tests
npm ci
npx playwright test              # 44 tests
npm run test:known-bugs          # 13 tests, expected to fail
npx playwright show-report       # HTML report
```

On a Mac, port 5000 is used by AirPlay Receiver. Turn it off in System Settings, General, AirDrop & Handoff, or the real-data container won't start.

## How to add a test

1. Pick the spec file for the endpoint you're testing, or add a new `*.spec.ts` under `specs/designed` or `specs/real`.
2. Use `FoodTrucksApi` to make the call and `trucksFrom` to check for a 200 and read the trucks.
3. If you need a new situation in the designed data, add a row to `data/csv/Mobile_Food_Facility_Permit.csv` and restart the designed container. Check that it doesn't change the answers other tests expect.
4. If the test describes a bug that isn't fixed yet, add `@known-bug` to its name and a comment with the bug ID.

## CI

`.github/workflows/api-tests.yml` builds the image, starts both containers, waits until they respond, type-checks the code and runs the suite on every pull request and push to main. It uploads the HTML report even when tests fail. A nightly job runs the known-bug tests without failing the build, so you can see when a fix lands.

## Stability and proof that the tests catch bugs

- **Stability:** The normal run is 44 passed in about 1 second. I also ran the whole suite 5 times with 4 parallel workers (`npx playwright test --repeat-each=5 --workers=4`): 220 of 220 passed in 3.2 seconds, with no flaky tests. That is what I expected, because no test changes data and each environment's data is fixed when the container starts.
- **Catching a real bug:** To check the tests would actually catch a regression, I commented out the status filter in `NearestFoodTrucks`, rebuilt the designed container and ran the nearest tests. 6 of 10 failed, exactly the ones I predicted beforehand: the nearest-five test (closer REQUESTED, EXPIRED and SUSPEND trucks jumped to the top), "closer trucks that are not approved are excluded", the three status tests (each returned five mixed trucks instead of only that status) and "unknown status returns an empty list". The 4 that kept passing (the limit of five, sorting by distance, and the two bad-input tests) don't depend on the status filter, so that is correct too. Then I put the code back and rebuilt.

## What I didn't cover, and why

- **Unit tests for the controller.** Those belong in C# next to the code, written by the developers. I focused on the API's behavior from the outside.
- **Real load testing.** My performance checks are a light guard, not a load test. For that I'd use k6 or JMeter with a realistic traffic pattern.
- **Security scanning.** I'd add a dependency vulnerability check and an OWASP ZAP baseline scan to the nightly run.

## With more time

1. Generate the response schema from the OpenAPI document and validate it with a library like Ajv, so docs and tests can't drift apart.
2. Property-based tests for distance: many random points, each checked against real distance.
3. A data-quality check that runs whenever the CSV is refreshed, flagging new rows with no location or unknown statuses.
4. Tighten the response time budget once I have a baseline from CI.

## How I used AI

I used Claude as an assistant throughout, and I want to be specific about which parts were which.

**What I wrote myself:** the project setup (`package.json`, `tsconfig.json`), `playwright.config.ts`, the designed dataset of 18 trucks, and all six spec files. For these I worked through a step-by-step guide from Claude, typing the code myself and making sure I understood each line before moving on.

**What Claude wrote and I reviewed and ran:** the API client and helpers (`support/api.ts`), the CSV oracle (`support/oracle.ts`), and the script behind the 76% and 50% numbers (`scripts/compare-nearest.mjs`), which I ran myself to confirm the result.

**What we did together:** the CI workflow, this document and FINDINGS.md.

**One decision I made over what the AI gave me:** the first thing Claude produced was a complete solution in C#. I set it aside and rebuilt the suite myself in TypeScript, step by step, because I needed to understand and own every line before submitting it, and TypeScript with Playwright is the stack I would actually use day to day.

**The judgment calls were mine:** what to test first and why, using a designed dataset alongside the real data, keeping known bugs as failing tests instead of locking them in as "expected", and the severity of each finding.

**How I checked the work:** I reproduced all nine bugs by hand with curl against the running containers, ran the suite against Rad AI's own Docker image, ran it 5 times in parallel to check it was stable, and broke the app on purpose to make sure the tests caught it.
