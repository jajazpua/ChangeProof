# Can a retry reserve twice?

In this synthetic pickup service, two requests can return the same booking ID while the capacity ledger records two reservations. The collection checks each response against the [agreed contract](docs/CONTRACT.md), then inspects bookings, held units and queued events.

[Postman collection](postman/ChangeProof_Pickup_Retries.postman_collection.json) · [Run history and artifacts](https://github.com/jajazpua/ChangeProof/actions/workflows/pickup-retries.yml) · [Runtime testing service](../../docs/API_REGRESSION_TESTING.md#retry-and-idempotency-checks)

## Run locally

From a checkout of ChangeProof with Node.js 24 and npm, run the following commands.

```sh
cd demo/pickup-retries
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run report
```

Installation needs the npm registry or a populated cache. All test traffic stays on `127.0.0.1`. The Newman runs need port 18765 available. The suite starts its own fixture for each profile and stops it afterward. Synthetic data lives in memory. There are no customer accounts, real messages or payments.

Open `ChangeProof_Retry_Report.html` in the new `results/<timestamp>/` directory. Expand any scenario to see actual and expected responses. The report command rechecks raw Newman JSON, JUnit XML, exit codes and `summary.json` before writing HTML. To repeat just that verification, use `npm run verify`. Both commands default to the newest run. Pass `-- results/<timestamp>` to choose an earlier run.

## Interpret the result

The [scenario plan](cases/plan.mjs) defines 13 cases across three operations. The reference run includes a lost acknowledgement, changes to an in-flight request, an expired key and a retry after cancellation. Each faulty fixture reuses one of those cases.

| Fixture | Case | Requests | Assertions | Failed | Newman exit |
| --- | --- | ---: | ---: | ---: | ---: |
| Reference | CP01–CP13 | 61 | 374 | 0 | 0 |
| Extra capacity deduction | CP01 | 4 | 26 | 1 | 1 |
| Lost key binding after a 504 | CP06 | 4 | 26 | 5 | 1 |
| Deadline extended on retry | CP08 | 4 | 23 | 3 | 1 |
| Duplicate release event | CP09 | 6 | 36 | 1 | 1 |

The four deliberate faults produce ten failed assertions. Their original failures remain in the reports. The outer test passes only when all 19 local tests and the reference run succeed and the controls produce exactly the expected wrong values and failures. A missing check, a skipped case, a transport error or an unexpected result fails the run. If the run fails, inspect the available files, including `unit.tap` and individual profile logs.

## Run in Postman Desktop

Start `node src/serve.mjs` separately. Import the collection, select **No environment** and disable automatic redirects. Use Collection Runner to run all folders or one complete folder in order, for one iteration. Leave localhost out of any proxy. Each folder initializes a fresh workspace. Stop the server with Ctrl+C before using `npm test`.

To reproduce a hidden duplicate, start `node src/serve.mjs double-hold` and run the folder **CP01 | Reordered fields**. The final audit should show four units instead of two, despite two identical successful booking responses.

## Continuous checks

[GitHub Actions](../../.github/workflows/pickup-retries.yml) runs on relevant pushes and pull requests to main, or manually. Download the run artifact for the collection and observed evidence. The upload step also runs after failures so partial results remain available for diagnosis. A complete successful run includes the HTML report, raw JSON, JUnit, TAP and exit codes.

For an intentional scenario change, edit the plan, regenerate the collection with `npm run build` and review any changed coverage totals in [the runner](src/run.mjs). A generated collection that differs from the checked-in copy fails verification.

The fixture uses virtual time and local state. Its results establish behavior only for this example. For customer work, agree on the retry rules and a permitted readback channel before testing.
