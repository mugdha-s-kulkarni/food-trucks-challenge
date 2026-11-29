# Findings

These are the problems I found while testing the Food Trucks API. Each one has an automated test that checks for the correct behavior, so the test fails today and will start passing once the bug is fixed. You'll see them tagged `@known-bug` in the test names.

How I rated severity:

- **High:** the user gets a wrong answer and has no way to tell.
- **Medium:** behavior is wrong or inconsistent, or there's a security or scaling risk.
- **Low:** cleanup items that don't affect users today.

| ID | What's wrong | Endpoint | Severity |
| --- | --- | --- | --- |
| BUG-001 | Missing coordinates are treated as (0, 0) instead of being rejected | nearestFoodTrucks | High |
| BUG-002 | "Nearest" is calculated with flat math on latitude/longitude, so results are often wrong | nearestFoodTrucks | High |
| BUG-003 | Impossible coordinates (like latitude 200) are accepted | nearestFoodTrucks | Medium |
| BUG-004 | Status filter is case-sensitive, while name search is not | searchByName, nearestFoodTrucks | Medium |
| BUG-005 | Street search can't filter by status, so expired and suspended permits always show up | searchByStreet | Medium |
| BUG-006 | Permits with no location (stored as 0, 0) are ranked as if they were real places | nearestFoodTrucks | Medium |
| BUG-007 | Searches load the whole table into memory and never page their results | searchByName, searchByStreet | Medium |
| BUG-008 | The Docker image runs in Development mode, which exposes Swagger and detailed error pages | Deployment | Medium |
| BUG-009 | HTTPS redirect is configured on an HTTP-only server, and middleware is in an unusual order | Startup | Low |

---

## BUG-001: Missing coordinates are treated as (0, 0)

**Steps:** `GET /api/MobileFoodTrucks/nearestFoodTrucks` with no latitude or longitude.

**Expected:** 400 Bad Request, saying latitude and longitude are required.

**Actual:** 200 OK with five trucks. The API quietly answers "what's nearest to 0, 0", which is a point in the Atlantic Ocean. The first results are the approved permits that have no location on file, because those are stored as 0, 0 too.

**Why it happens:** `latitude` and `longitude` are plain `double` parameters. A plain number can't be "missing", so .NET fills in 0 and the request goes through.

**Why it matters:** a client bug, like lost GPS or a misspelled parameter, turns into a confident wrong answer instead of an error. Nobody would notice.

**Suggested fix:** make both parameters nullable and required (`double?` with `[Required]`), or validate them explicitly.

**Test:** `nearest.spec.ts` › missing coordinates are rejected with 400

## BUG-002: "Nearest" uses flat math on degrees

**Steps:** `GET .../nearestFoodTrucks?latitude=37.7577&longitude=-122.388` (22nd St and 3rd St, Dogpatch)

**Expected:** the five approved trucks that are actually closest.

**Actual:** the API skips a truck about 426 m away and returns one about 437 m away instead. From Union Square (37.788, -122.4075) it returns the right five trucks but in the wrong order.

**Why it happens:** the code sorts by (difference in latitude)² + (difference in longitude)². That treats a degree of longitude the same as a degree of latitude, but in San Francisco a degree of longitude is only about 79% as long. East-west distances get overstated, so trucks to the east look farther away than they are.

**How often:** I compared this method against real geographic distance at 1,681 evenly spaced points across San Francisco, using the real data. The order of the five results was different at about 76% of points, and a different set of trucks came back at about 50%. You can rerun this with `node scripts/compare-nearest.mjs` from `tests/api-tests`. The distance errors are usually tens of meters, but this is the main thing the endpoint is for, and it's wrong in a consistent way.

**Suggested fix:** scale the longitude difference by cos(latitude), which is accurate enough at city scale, or use the haversine formula or a spatial query.

**Tests:** `nearest.spec.ts` › ranking uses real distance, not raw degrees; `real-data.spec.ts` › Union Square and Dogpatch tests

## BUG-003: Impossible coordinates are accepted

**Steps:** `GET .../nearestFoodTrucks?latitude=200&longitude=-122.4`

**Expected:** 400. Latitude has to be between -90 and 90, longitude between -180 and 180.

**Actual:** 200 with five trucks.

**Tests:** `nearest.spec.ts` › out-of-range coordinates (4 cases, one past each limit)

## BUG-004: Status filter is case-sensitive

**Steps:** `GET .../searchByName?name=brazuca&status=approved`

**Expected:** the same 38 results as `status=APPROVED`, since name search already ignores case.

**Actual:** an empty list. The same thing happens on nearestFoodTrucks.

**Why it matters:** an empty result looks like "there are no trucks", not "you typed the status in lowercase". A related point: an unknown status like `status=FOO` also returns 200 with an empty list instead of a 400, so typos are never caught.

**Tests:** `search-by-name.spec.ts` and `nearest.spec.ts` › lowercase status should match

## BUG-005: Street search can't filter by status

**Steps:** `GET .../searchByStreet?street=market st&status=APPROVED`

**Expected:** only active permits, the same way the other two endpoints work.

**Actual:** the status parameter is ignored. All 23 permits on Market St come back, including expired and suspended ones.

**Why it matters:** people could be sent to trucks that aren't allowed to operate. I'd call this a product gap more than a crash, but it's inconsistent with the rest of the API.

**Test:** `search-by-street.spec.ts` › should be able to exclude inactive permits

## BUG-006: Permits with no location are ranked like real places

**Data:** 33 rows in the CSV have latitude and longitude of 0. Eight of them are APPROVED.

**Actual:** they're sorted by distance like any other truck. On their own they only show up for searches near 0, 0, but combined with BUG-001 they become the top results.

**Suggested fix:** leave (0, 0) rows out of the distance search, or store missing coordinates as null.

**Test:** `nearest.spec.ts` › trucks with no location are never returned. To be upfront, this test queries near (0.1, 0.1), which isn't a realistic location. I used it to isolate the behavior; the real-world impact comes through BUG-001.

## BUG-007: Full table loaded on every search, no paging

**Found by:** reading the controller code.

**What happens:** `searchByName` and `searchByStreet` call `.ToList()` before filtering, so every request reads every row into memory and then filters in C#. None of the endpoints page their results, so a broad search returns everything in one response.

**Why it matters:** with 488 rows you'd never notice. As the data or traffic grows, response time and memory grow with it.

**Suggested fix:** filter in the database query (move the `.Where` before `.ToList()`), and add paging (`skip` and `take` parameters, or a maximum page size).

**Tests:** `nonfunctional.spec.ts` sets a response time budget so a slowdown would show up; this one isn't a known-bug test.

## BUG-008: Docker image runs in Development mode

**What happens:** the Dockerfile sets `ASPNETCORE_ENVIRONMENT=Development`. In Development, Swagger UI is public and unhandled errors return the developer exception page, which includes stack traces and internal file paths.

**Why it matters:** if this image were deployed as is, it would leak internal details.

**Suggested fix:** default the image to Production and turn Swagger on explicitly only where it's needed.

**Test:** `nonfunctional.spec.ts` › container should not expose Swagger UI

## BUG-009: Startup configuration

- `UseHttpsRedirection()` is on, but the app only listens on HTTP (port 5000), so there's nowhere to redirect to. The startup log shows `Failed to determine the https port for redirect`.
- `UseRouting()` is called after `MapControllers()`. It works today because .NET adds routing on its own, but the order is fragile and worth cleaning up.
- The port in `launchSettings.json` (5041) is ignored because `appsettings.json` sets 5000. Two settings for the same thing is confusing.

**How I found it:** the startup log and reading `Program.cs`. No automated test, since these don't change what users get today.

---

## Data notes (not bugs)

- 14 rows have no facility type.
- Statuses in the data: APPROVED 235, REQUESTED 119, EXPIRED 107, SUSPEND 25, ISSUED 2. I'm not sure what ISSUED means compared to APPROVED. I'd ask the team which statuses mean "this truck can operate today".
- The CSV's `locationid` isn't imported, so IDs are generated on load and change if the database is rebuilt.
- On macOS, port 5000 is taken by AirPlay Receiver, so `dotnet run` fails until you turn that off. Worth a line in the README for Mac users.
