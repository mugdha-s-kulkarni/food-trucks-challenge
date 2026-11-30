# Testing the Food Trucks API

**Mugdha Kulkarni**

## Summary

I tested the API from the outside, the way a real client would use it, with Playwright and TypeScript. The suite has **57 tests that pass** and **15 known-bug tests** that fail on purpose, one or more for each problem I found.

The most important finding is that `nearestFoodTrucks`, the main feature, often returns the wrong trucks. Across 1,681 points in San Francisco, it gets the order wrong about 76% of the time and returns a different set of trucks about half the time (BUG-002). It also answers requests that have no coordinates at all instead of rejecting them (BUG-001). All nine findings are written up in the [Findings](#findings) section below.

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
| `specs/designed/nearest.spec.ts` | 12 | Five nearest approved trucks in order, non-approved trucks excluded, limit of five, sorted by real distance, each status, unknown status, default status same as explicit APPROVED, a truck at the exact point comes first, non-numeric latitude and longitude |
| `specs/designed/search-by-name.spec.ts` | 18 | Partial and case-insensitive matching (checking which records, not just how many), status filter, unknown status, special characters, injection-style input, very long input, no match, missing, empty and blank name |
| `specs/designed/search-by-street.spec.ts` | 10 | Partial and case-insensitive matching, full address, no match, missing, empty and blank street, injection-style input |
| `specs/designed/contract.spec.ts` | 7 | Response shape and types for every endpoint, structured error body (status, title, which field), 405 for a POST, 404 for an unknown route, OpenAPI document |
| `specs/real/real-data.spec.ts` | 8 | Name, status and street results match the CSV record by record, every field including food items; a known record imported field by field; nearest from Union Square stays inside SF |
| `specs/real/nonfunctional.spec.ts` | 2 | p95 response time under 500 ms per endpoint, counting only correct responses; 50 requests at once all succeed with the right content |
| **Total** | **57** | Plus **15** known-bug tests spread across these files |

The [test case matrix](#appendix-test-case-matrix) at the end of this document lists all 72 tests one by one, with what each checks, the risk it covers and the finding it belongs to.

`support/api.ts` holds a small client so the tests read like behavior instead of URLs, a `trucksFrom` helper that checks every successful response is a 200 JSON list, a distance function, and a field and type check. `support/oracle.ts` reads the real CSV and works out the correct nearest trucks.

## Known bugs as tests

For each bug, I wrote a test that expects the **correct** behavior and tagged it `@known-bug`. These are left out of the normal run, so a failing build always means something new broke. They run separately (`npm run test:known-bugs`) and in a nightly CI job. When a bug is fixed, its test starts passing and the tag can come off.

I didn't want to write tests that treat the current, wrong behavior as correct. That would lock the bugs in.

## Findings

These are the problems I found while testing the Food Trucks API. Each of the first six, and BUG-008, has automated tests that check for the correct behavior, so they fail today and will start passing once the bug is fixed. BUG-007 and BUG-009 were found by reading the code and the startup log. The [test case matrix](#appendix-test-case-matrix) at the end lists which tests cover which finding. You'll see them tagged `@known-bug` in the test names.

How I classified each finding:

- **Defect:** the behavior is wrong by any reasonable reading, such as a wrong answer or accepting impossible input.
- **Requirement question:** the README doesn't say what should happen, so I wrote down what I'd expect and would confirm it with the product owner before calling it a bug. BUG-004 (should status ignore case?) and BUG-005 (should street search filter by status?) are these.
- **Hardening:** works today, but is a deployment or configuration risk. BUG-008 (Development mode in the shipped image) and BUG-009 (startup configuration) are these. The README itself shows Swagger in Docker, so BUG-008 is about what a production image should do.

How I rated severity:

- **High:** the user gets a wrong answer and has no way to tell.
- **Medium:** behavior is wrong or inconsistent, or there's a security or scaling risk.
- **Low:** cleanup items that don't affect users today.

| ID | What's wrong | Endpoint | Severity | Type |
| --- | --- | --- | --- | --- |
| BUG-001 | A missing latitude or longitude is treated as 0 instead of being rejected | nearestFoodTrucks | High | Defect |
| BUG-002 | "Nearest" is calculated with flat math on latitude/longitude, so results are often wrong | nearestFoodTrucks | High | Defect |
| BUG-003 | Impossible coordinates (like latitude 200) are accepted | nearestFoodTrucks | Medium | Defect |
| BUG-004 | Status filter is case-sensitive, while name search is not | searchByName, nearestFoodTrucks | Medium | Requirement question |
| BUG-005 | Street search can't filter by status, so expired and suspended permits always show up | searchByStreet | Medium | Requirement question |
| BUG-006 | Permits with no location (stored as 0, 0) are ranked as if they were real places | nearestFoodTrucks | Medium | Defect |
| BUG-007 | Searches load the whole table into memory and never page their results | searchByName, searchByStreet | Medium | Defect (scaling) |
| BUG-008 | The Docker image runs in Development mode, which exposes Swagger and detailed error pages | Deployment | Medium | Hardening |
| BUG-009 | HTTPS redirect is configured on an HTTP-only server, and middleware is in an unusual order | Startup | Low | Hardening |


### BUG-001: A missing coordinate is treated as 0

**Steps:** `GET /api/MobileFoodTrucks/nearestFoodTrucks` with no latitude or longitude. Also with only one of them, for example `?longitude=-122.4194`.

**Expected:** 400 Bad Request, saying latitude and longitude are required.

**Actual:** 200 OK with five trucks. The API quietly answers "what's nearest to 0, 0", which is a point in the Atlantic Ocean. The first results are the approved permits that have no location on file, because those are stored as 0, 0 too. The same happens when only one coordinate is missing: the missing one becomes 0 and the request still returns 200. By contrast, an empty value (`latitude=`) is rejected with 400, because .NET treats "sent but empty" as invalid and "not sent" as the default value.

**Why it happens:** `latitude` and `longitude` are plain `double` parameters. A plain number can't be "missing", so .NET fills in 0 and the request goes through.

**Why it matters:** a client bug, like lost GPS or a misspelled parameter, turns into a confident wrong answer instead of an error. Nobody would notice.

**Suggested fix:** make both parameters nullable and required (`double?` with `[Required]`), or validate them explicitly.

**Tests:** `nearest.spec.ts` › missing coordinates are rejected with 400; missing latitude alone and missing longitude alone are rejected with 400

### BUG-002: "Nearest" uses flat math on degrees

**Steps:** `GET .../nearestFoodTrucks?latitude=37.7577&longitude=-122.388` (22nd St and 3rd St, Dogpatch)

**Expected:** the five approved trucks that are actually closest.

**Actual:** the API skips a truck about 426 m away and returns one about 437 m away instead. From Union Square (37.788, -122.4075) it returns the right five trucks but in the wrong order.

**Why it happens:** the code sorts by (difference in latitude)² + (difference in longitude)². That treats a degree of longitude the same as a degree of latitude, but in San Francisco a degree of longitude is only about 79% as long. East-west distances get overstated, so trucks to the east look farther away than they are.

**How often:** I compared this method against real geographic distance at 1,681 evenly spaced points across San Francisco, using the real data. The order of the five results was different at about 76% of points, and a different set of trucks came back at about 50%. You can rerun this with `node scripts/compare-nearest.mjs` from `tests/api-tests`. The distance errors are usually tens of meters, but this is the main thing the endpoint is for, and it's wrong in a consistent way.

**Suggested fix:** scale the longitude difference by cos(latitude), which is accurate enough at city scale, or use the haversine formula or a spatial query.

**Tests:** `nearest.spec.ts` › ranking uses real distance, not raw degrees; `real-data.spec.ts` › Union Square and Dogpatch tests

### BUG-003: Impossible coordinates are accepted

**Steps:** `GET .../nearestFoodTrucks?latitude=200&longitude=-122.4`

**Expected:** 400. Latitude has to be between -90 and 90, longitude between -180 and 180.

**Actual:** 200 with five trucks.

**Tests:** `nearest.spec.ts` › out-of-range coordinates (4 cases, one past each limit)

### BUG-004: Status filter is case-sensitive

**Steps:** `GET .../searchByName?name=brazuca&status=approved`

**Expected:** the same 38 results as `status=APPROVED`, since name search already ignores case.

**Actual:** an empty list. The same thing happens on nearestFoodTrucks.

**Why it matters:** an empty result looks like "there are no trucks", not "you typed the status in lowercase". A related point: an unknown status like `status=FOO` also returns 200 with an empty list instead of a 400, so typos are never caught.

**Tests:** `search-by-name.spec.ts` and `nearest.spec.ts` › lowercase status should match

### BUG-005: Street search can't filter by status

**Steps:** `GET .../searchByStreet?street=market st&status=APPROVED`

**Expected:** only active permits, the same way the other two endpoints work.

**Actual:** the status parameter is ignored. All 23 permits on Market St come back, including expired and suspended ones.

**Why it matters:** people could be sent to trucks that aren't allowed to operate. I'd call this a product gap more than a crash, but it's inconsistent with the rest of the API.

**Test:** `search-by-street.spec.ts` › should be able to exclude inactive permits

### BUG-006: Permits with no location are ranked like real places

**Data:** 33 rows in the CSV have latitude and longitude of 0. Eight of them are APPROVED.

**Actual:** they're sorted by distance like any other truck. On their own they only show up for searches near 0, 0, but combined with BUG-001 they become the top results.

**Suggested fix:** leave (0, 0) rows out of the distance search, or store missing coordinates as null.

**Test:** `nearest.spec.ts` › trucks with no location are never returned. To be upfront, this test queries near (0.1, 0.1), which isn't a realistic location. I used it to isolate the behavior; the real-world impact comes through BUG-001.

### BUG-007: Full table loaded on every search, no paging

**Found by:** reading the controller code.

**What happens:** `searchByName` and `searchByStreet` call `.ToList()` before filtering, so every request reads every row into memory and then filters in C#. None of the endpoints page their results, so a broad search returns everything in one response.

**Why it matters:** with 488 rows you'd never notice. As the data or traffic grows, response time and memory grow with it.

**Suggested fix:** filter in the database query (move the `.Where` before `.ToList()`), and add paging (`skip` and `take` parameters, or a maximum page size).

**Tests:** `nonfunctional.spec.ts` sets a response time budget so a slowdown would show up; this one isn't a known-bug test.

### BUG-008: Docker image runs in Development mode

**What happens:** the Dockerfile sets `ASPNETCORE_ENVIRONMENT=Development`. In Development, Swagger UI is public and unhandled errors return the developer exception page, which includes stack traces and internal file paths.

**Why it matters:** if this image were deployed as is, it would leak internal details.

**Suggested fix:** default the image to Production and turn Swagger on explicitly only where it's needed.

**Test:** `nonfunctional.spec.ts` › container should not expose Swagger UI

### BUG-009: Startup configuration

- `UseHttpsRedirection()` is on, but the app only listens on HTTP (port 5000), so there's nowhere to redirect to. The startup log shows `Failed to determine the https port for redirect`.
- `UseRouting()` is called after `MapControllers()`. It works today because .NET adds routing on its own, but the order is fragile and worth cleaning up.
- The port in `launchSettings.json` (5041) is ignored because `appsettings.json` sets 5000. Two settings for the same thing is confusing.

**How I found it:** the startup log and reading `Program.cs`. No automated test, since these don't change what users get today.


### Data notes (not bugs)

- 14 rows have no facility type.
- Statuses in the data: APPROVED 235, REQUESTED 119, EXPIRED 107, SUSPEND 25, ISSUED 2. I'm not sure what ISSUED means compared to APPROVED. I'd ask the team which statuses mean "this truck can operate today".
- The CSV's `locationid` isn't imported, so IDs are generated on load and change if the database is rebuilt.
- On macOS, port 5000 is taken by AirPlay Receiver, so `dotnet run` fails until you turn that off. Worth a line in the README for Mac users.

## Assumptions and open questions

The README doesn't define expected behavior, so I made these assumptions. In a real team I'd confirm them before treating anything as a bug.

- **"Nearest" means real distance on the ground.** The current code doesn't do that.
- **A missing or impossible coordinate should be an error,** not a silent default.
- **Status values should be case-insensitive,** like names are.
- **Searching by street should be able to hide inactive permits,** like the other endpoints.
- **Which statuses mean a truck can operate?** I treated APPROVED as active. ISSUED (2 rows) is unclear to me.
- **Should results be paged,** and is there a maximum page size?

## How to run it

**Prerequisites:** Docker, Node.js 20 and npm. The commands are for a Bash-compatible shell (macOS, Linux, Git Bash or WSL).

**1. Start the two environments** from the repo root:

```bash
docker build -t foodtrucksapi .
docker run -d --name foodtrucks-real -p 5000:5000 foodtrucksapi
docker run -d --name foodtrucks-designed -p 5001:5000 \
  -v "$(pwd)/tests/api-tests/data/csv:/app/csv" foodtrucksapi
```

Real data runs on port 5000 and the designed data on port 5001. Wait until both answer with 200:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:5000/swagger/v1/swagger.json
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:5001/swagger/v1/swagger.json
```

On a Mac, port 5000 is used by AirPlay Receiver. Turn it off in System Settings, General, AirDrop & Handoff, or the real-data container won't start.

**2. Run the tests:**

```bash
cd tests/api-tests
npm ci
npm run typecheck
npm test                  # regression suite, known bugs excluded
npm run test:designed     # optional: designed-data tests only
npm run test:real         # optional: real-data tests only
npm run report            # open the HTML report
```

**3. Run the known-bug tests.** They expect the correct behavior, so they fail until each bug is fixed:

```bash
npm run test:known-bugs
```

This command works on Windows too (it uses `cross-env`). It overwrites the previous HTML report, so look at or save the regression report first. Reports go to `playwright-report/` (HTML) and `test-results/junit.xml` (JUnit). A failed test keeps a trace of its requests, which you can open from the HTML report.

**4. Clean up:**

```bash
docker rm -f foodtrucks-real foodtrucks-designed
```

## How to add a test

1. Pick the spec file for the endpoint you're testing, or add a new `*.spec.ts` under `specs/designed` or `specs/real`.
2. Use `FoodTrucksApi` to make the call and `trucksFrom` to check for a 200 and read the trucks.
3. If you need a new situation in the designed data, add a row to `data/csv/Mobile_Food_Facility_Permit.csv` and restart the designed container. Check that it doesn't change the answers other tests expect.
4. If the test describes a bug that isn't fixed yet, add `@known-bug` to its name and a comment with the bug ID.

## CI

`.github/workflows/api-tests.yml` builds the image, starts both containers, waits until they respond (and fails with a clear error and the container logs if they don't), type-checks the code and runs the regression suite on every pull request and push. The nightly run does the same, then also runs the known-bug tests without failing the build, so you can see when a fix lands. The regression and known-bug reports are uploaded as separate artifacts, so one never hides the other.

## Stability and proof that the tests catch bugs

- **Stability:** The normal run is 57 passed in under 1 second. I also ran the whole suite 5 times with 4 parallel workers (`npx playwright test --repeat-each=5 --workers=4`): 285 of 285 passed in 3.5 seconds, with no flaky tests. That is what I expected, because no test changes data and each environment's data is fixed when the container starts.
- **Catching a real bug:** To check the tests would actually catch a regression, I commented out the status filter in `NearestFoodTrucks`, rebuilt the designed container and ran the nearest tests. 6 of 10 failed, exactly the ones I predicted beforehand: the nearest-five test (closer REQUESTED, EXPIRED and SUSPEND trucks jumped to the top), "closer trucks that are not approved are excluded", the three status tests (each returned five mixed trucks instead of only that status) and "unknown status returns an empty list". The 4 that kept passing (the limit of five, sorting by distance, and the two bad-input tests) don't depend on the status filter, so that is correct too. Then I put the code back and rebuilt.
- **CI:** the workflow is green on every trigger (pull request, push, nightly schedule and manual run). The latest manual run, which runs both the regression suite and the known-bug tests, is [run 46370762799](https://github.com/mugdha-s-kulkarni/food-trucks-challenge/actions/runs/46370762799). Its regression and known-bug reports are attached to the run as separate downloads.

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

**What we did together:** the CI workflow and this document.

**The judgment calls were mine:** what to test first and why, using a designed dataset alongside the real data, keeping known bugs as failing tests instead of locking them in as "expected", and the severity of each finding.

**How I checked the work:** I reproduced all nine bugs by hand with curl against the running containers, ran the suite against Rad AI's own Docker image, ran it 5 times in parallel to check it was stable, and broke the app on purpose to make sure the tests caught it.

## Appendix: Test case matrix

This lists every automated test in `tests/api-tests`, with what it checks, which risk it covers and which finding it belongs to. Parameterized tests are listed one row per case, so the totals match `npx playwright test --list`.

**72 tests: 57 regression, 15 known-bug.** IDs are for this document only; the Location column gives the file and line of each test in the code. `@smoke` marks the smoke subset (`npx playwright test --grep @smoke`).

### Risks (from the risk ranking above)

| ID | Risk |
| --- | --- |
| R1 | Nearest or search returns the wrong trucks |
| R2 | Inactive trucks shown as available |
| R3 | Data loaded incorrectly |
| R4 | Bad input accepted or crashing the app |
| R5 | Response format changes and breaks clients |
| R6 | Slow or unstable under load |
| R7 | Unsafe deployment settings |

### Summary

| Area | File under `specs/` | Regression | Known bug | Total |
| --- | --- | ---: | ---: | ---: |
| Nearest (GEO) | `designed/nearest.spec.ts` | 12 | 10 | 22 |
| Name search (NAME) | `designed/search-by-name.spec.ts` | 18 | 1 | 19 |
| Street search (STREET) | `designed/search-by-street.spec.ts` | 10 | 1 | 11 |
| Contract (CON) | `designed/contract.spec.ts` | 7 | 0 | 7 |
| Real data (REAL) | `real/real-data.spec.ts` | 8 | 2 | 10 |
| Non-functional (NF) | `real/nonfunctional.spec.ts` | 2 | 1 | 3 |
| **Total** | | **57** | **15** | **72** |

### Known-bug tests by finding

| Finding | Tests |
| --- | --- |
| BUG-001 | GEO-13, GEO-14, GEO-15 |
| BUG-002 | GEO-20, REAL-09, REAL-10 |
| BUG-003 | GEO-16, GEO-17, GEO-18, GEO-19 |
| BUG-004 | GEO-22, NAME-19 |
| BUG-005 | STREET-11 |
| BUG-006 | GEO-21 |
| BUG-008 | NF-03 |
| BUG-007 | No known-bug test: found by reading the code; NF-01 would show a slowdown |
| BUG-009 | No test: startup configuration that doesn't change what users get |

### All tests


#### Nearest

| ID | Scenario | Expected | Suite | Risk | Finding | Location |
| --- | --- | --- | --- | --- | --- | --- |
| GEO-01 | Nearest from the reference point @smoke | Taco Loco, Curry Up Now, Burger Barn, Pizza Planet Cart, Sushi Roll, in that order | Regression | R1 |  | `designed/nearest.spec.ts:9` |
| GEO-02 | Closer trucks that are not approved | Every result is APPROVED | Regression | R2 |  | `designed/nearest.spec.ts:17` |
| GEO-03 | Limit of five | Exactly 5 results; Far Away Falafel (6th) excluded | Regression | R1 |  | `designed/nearest.spec.ts:23` |
| GEO-04 | Sorted by real distance | Haversine distance never decreases down the list | Regression | R1 |  | `designed/nearest.spec.ts:30` |
| GEO-05 | Status EXPIRED | 2 results, all EXPIRED | Regression | R2 |  | `designed/nearest.spec.ts:38` |
| GEO-06 | Status REQUESTED | 1 result, REQUESTED | Regression | R2 |  | `designed/nearest.spec.ts:38` |
| GEO-07 | Status SUSPEND | 1 result, SUSPEND | Regression | R2 |  | `designed/nearest.spec.ts:38` |
| GEO-08 | Unknown status | Empty list | Regression | R2 |  | `designed/nearest.spec.ts:46` |
| GEO-09 | Non-numeric latitude | 400 | Regression | R4 |  | `designed/nearest.spec.ts:50` |
| GEO-10 | Non-numeric longitude | 400 | Regression | R4 |  | `designed/nearest.spec.ts:56` |
| GEO-11 | Default status vs explicit APPROVED | Identical results | Regression | R2 |  | `designed/nearest.spec.ts:62` |
| GEO-12 | Truck at exactly the requested point | Taco Loco, 100 MARKET ST, APPROVED comes first | Regression | R1 |  | `designed/nearest.spec.ts:71` |
| GEO-13 | Missing latitude only | 400 | Known bug | R4 | BUG-001 | `designed/nearest.spec.ts:78` |
| GEO-14 | Missing longitude only | 400 | Known bug | R4 | BUG-001 | `designed/nearest.spec.ts:78` |
| GEO-15 | Both coordinates missing | 400 | Known bug | R4 | BUG-001 | `designed/nearest.spec.ts:84` |
| GEO-16 | Latitude 200 | 400 | Known bug | R4 | BUG-003 | `designed/nearest.spec.ts:90` |
| GEO-17 | Latitude -91 | 400 | Known bug | R4 | BUG-003 | `designed/nearest.spec.ts:90` |
| GEO-18 | Longitude 181 | 400 | Known bug | R4 | BUG-003 | `designed/nearest.spec.ts:90` |
| GEO-19 | Longitude -500 | 400 | Known bug | R4 | BUG-003 | `designed/nearest.spec.ts:90` |
| GEO-20 | East vs north pair (1.01 km vs 1.11 km) | East Empanadas before North Nachos | Known bug | R1 | BUG-002 | `designed/nearest.spec.ts:96` |
| GEO-21 | Truck with no location (0, 0) | Never returned | Known bug | R1 | BUG-006 | `designed/nearest.spec.ts:103` |
| GEO-22 | Lowercase status approved | Same 5 as APPROVED | Known bug | R2 | BUG-004 | `designed/nearest.spec.ts:110` |

#### Name search

| ID | Scenario | Expected | Suite | Risk | Finding | Location |
| --- | --- | --- | --- | --- | --- | --- |
| NAME-01 | Partial name taco @smoke | Taco Loco (x2), Taco Truck Express, across statuses | Regression | R1 |  | `designed/search-by-name.spec.ts:5` |
| NAME-02 | Case: TACO LOCO | Taco Loco at 100 MARKET ST (APPROVED) and 150 MARKET ST (EXPIRED) | Regression | R1 |  | `designed/search-by-name.spec.ts:12` |
| NAME-03 | Case: taco loco | Same two records | Regression | R1 |  | `designed/search-by-name.spec.ts:12` |
| NAME-04 | Case: TaCo LoCo | Same two records | Regression | R1 |  | `designed/search-by-name.spec.ts:12` |
| NAME-05 | Taco Loco, status APPROVED | 1 result, 100 MARKET ST | Regression | R2 |  | `designed/search-by-name.spec.ts:24` |
| NAME-06 | Taco Loco, status EXPIRED | 1 result, 150 MARKET ST | Regression | R2 |  | `designed/search-by-name.spec.ts:24` |
| NAME-07 | Special characters: Café | Café Olé only | Regression | R4 |  | `designed/search-by-name.spec.ts:33` |
| NAME-08 | Special characters: Joe's | Joe's Hot Dogs only | Regression | R4 |  | `designed/search-by-name.spec.ts:33` |
| NAME-09 | Special characters: Bánh Mì & Co | Bánh Mì & Co only | Regression | R4 |  | `designed/search-by-name.spec.ts:33` |
| NAME-10 | Injection-style: ' OR 1=1 -- | Empty list | Regression | R4 |  | `designed/search-by-name.spec.ts:41` |
| NAME-11 | Wildcard: % | Empty list | Regression | R4 |  | `designed/search-by-name.spec.ts:41` |
| NAME-12 | Wildcard: _ | Empty list | Regression | R4 |  | `designed/search-by-name.spec.ts:41` |
| NAME-13 | No match | Empty list, not an error | Regression | R1 |  | `designed/search-by-name.spec.ts:46` |
| NAME-14 | 5,000-character name | 200, empty list | Regression | R4 |  | `designed/search-by-name.spec.ts:50` |
| NAME-15 | Missing name | 400 | Regression | R4 |  | `designed/search-by-name.spec.ts:57` |
| NAME-16 | Empty name "" | 400 | Regression | R4 |  | `designed/search-by-name.spec.ts:62` |
| NAME-17 | Blank name " " | 400 | Regression | R4 |  | `designed/search-by-name.spec.ts:62` |
| NAME-18 | Unknown status | Empty list | Regression | R2 |  | `designed/search-by-name.spec.ts:67` |
| NAME-19 | Lowercase status approved | 1 result, like APPROVED | Known bug | R2 | BUG-004 | `designed/search-by-name.spec.ts:71` |

#### Street search

| ID | Scenario | Expected | Suite | Risk | Finding | Location |
| --- | --- | --- | --- | --- | --- | --- |
| STREET-01 | Street MARKET @smoke | Exactly the 5 Market St addresses | Regression | R1 |  | `designed/search-by-street.spec.ts:5` |
| STREET-02 | Case: market st | 5 results | Regression | R1 |  | `designed/search-by-street.spec.ts:13` |
| STREET-03 | Full address 100 MARKET ST | Taco Loco only | Regression | R1 |  | `designed/search-by-street.spec.ts:17` |
| STREET-04 | No match | Empty list | Regression | R1 |  | `designed/search-by-street.spec.ts:23` |
| STREET-05 | Missing street | 400 | Regression | R4 |  | `designed/search-by-street.spec.ts:27` |
| STREET-06 | Empty street "" | 400 | Regression | R4 |  | `designed/search-by-street.spec.ts:32` |
| STREET-07 | Blank street " " | 400 | Regression | R4 |  | `designed/search-by-street.spec.ts:32` |
| STREET-08 | Injection-style: ' OR 1=1 -- | Empty list | Regression | R4 |  | `designed/search-by-street.spec.ts:38` |
| STREET-09 | Wildcard: % | Empty list | Regression | R4 |  | `designed/search-by-street.spec.ts:38` |
| STREET-10 | Wildcard: _ | Empty list | Regression | R4 |  | `designed/search-by-street.spec.ts:38` |
| STREET-11 | Street plus status APPROVED | Only APPROVED results | Known bug | R2 | BUG-005 | `designed/search-by-street.spec.ts:43` |

#### Contract

| ID | Scenario | Expected | Suite | Risk | Finding | Location |
| --- | --- | --- | --- | --- | --- | --- |
| CON-01 | searchByName response shape | 200, JSON list, non-empty, every truck has the 8 fields with the right types | Regression | R5 |  | `designed/contract.spec.ts:14` |
| CON-02 | searchByStreet response shape | Same | Regression | R5 |  | `designed/contract.spec.ts:14` |
| CON-03 | nearestFoodTrucks response shape | Same | Regression | R5 |  | `designed/contract.spec.ts:14` |
| CON-04 | Validation error body | 400, application/problem+json, status 400, a title, errors.name is a list of messages | Regression | R5 |  | `designed/contract.spec.ts:26` |
| CON-05 | POST to a GET-only endpoint | 405 | Regression | R5 |  | `designed/contract.spec.ts:38` |
| CON-06 | Unknown route | 404 | Regression | R5 |  | `designed/contract.spec.ts:44` |
| CON-07 | OpenAPI document | Lists all three endpoints | Regression | R5 |  | `designed/contract.spec.ts:48` |

#### Real data

| ID | Scenario | Expected | Suite | Risk | Finding | Location |
| --- | --- | --- | --- | --- | --- | --- |
| REAL-01 | Name brazuca @smoke | Same records as the CSV, every field | Regression | R3 |  | `real/real-data.spec.ts:23` |
| REAL-02 | Name catering, status APPROVED | Same records as the CSV, every field | Regression | R3 |  | `real/real-data.spec.ts:32` |
| REAL-03 | Name catering, status EXPIRED | Same records as the CSV, every field | Regression | R3 |  | `real/real-data.spec.ts:32` |
| REAL-04 | Name catering, status REQUESTED | Same records as the CSV, every field | Regression | R3 |  | `real/real-data.spec.ts:32` |
| REAL-05 | Name catering, status SUSPEND | Same records as the CSV, every field | Regression | R3 |  | `real/real-data.spec.ts:32` |
| REAL-06 | Street market st | Same records as the CSV, every field | Regression | R3 |  | `real/real-data.spec.ts:41` |
| REAL-07 | Known record: The Geez Freeze | Name, address, status, type, food items and coordinates match the CSV | Regression | R3 |  | `real/real-data.spec.ts:49` |
| REAL-08 | Nearest from Union Square @smoke | 5 APPROVED trucks inside the San Francisco bounding box | Regression | R1 |  | `real/real-data.spec.ts:65` |
| REAL-09 | Nearest from Union Square vs oracle | Same addresses in the same order as real distance | Known bug | R1 | BUG-002 | `real/real-data.spec.ts:78` |
| REAL-10 | Nearest from Dogpatch vs oracle | Same five trucks as real distance | Known bug | R1 | BUG-002 | `real/real-data.spec.ts:86` |

#### Non-functional

| ID | Scenario | Expected | Suite | Risk | Finding | Location |
| --- | --- | --- | --- | --- | --- | --- |
| NF-01 | p95 response time, 20 calls per endpoint | Every call 200 with a list; p95 under 500 ms | Regression | R6 |  | `real/nonfunctional.spec.ts:5` |
| NF-02 | 50 concurrent requests | All 200; name results contain "truck", nearest results are 5 APPROVED | Regression | R6 |  | `real/nonfunctional.spec.ts:30` |
| NF-03 | Swagger UI in the shipped container | 404 | Known bug | R7 | BUG-008 | `real/nonfunctional.spec.ts:50` |

Expected results are what each test asserts. For the known-bug tests, that is the behavior I believe is correct; the [Findings](#findings) section says which of those are clear defects and which are questions for the product owner.
