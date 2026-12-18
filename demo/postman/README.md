# Can HTTP 200 hide a broken response?

Try the same `GET /health` request against three synthetic responses. Each returns HTTP 200 and valid JSON. The contract requires `details.state` to be a string.

| Scenario | `details.state` | Expected Postman result | Newman exit |
| --- | --- | --- | --- |
| `healthy` | `"ready"` | 4 of 4 pass | 0 |
| `missing-field` | Absent | Only JSON Schema fails | 1 |
| `wrong-type` | `7` | Only JSON Schema fails | 1 |

**[Sample HTML report](report.html)** · **[JSON results](report.json)**
Download the raw HTML and open it locally to view the three scenarios together.

## Start the local API

Save [fixture.py](fixture.py) and [ChangeProof.postman_collection.json](ChangeProof.postman_collection.json) in the same folder. From that folder, run the server with Python 3.10 or later.

```sh
python fixture.py healthy
```

Leave the server running. To reproduce either failure, press **Ctrl+C**, restart with `python fixture.py missing-field` or `python fixture.py wrong-type`, then repeat the request. The server listens only on `127.0.0.1`. No API key is needed.

## Run in Postman Desktop

1. Select **Import** and open the collection file.
2. Use **No environment** so the collection's `baseUrl` stays at `http://127.0.0.1:8765`.
3. Open the GET request, select **Send**, and inspect **Test Results**. Check the status, JSON media type, valid JSON and JSON Schema assertions.

## Run with Newman

With Node.js and npm installed, open a second terminal in the same folder. This command prints the outcome and saves a JSON report for the current run.

```sh
npx --yes newman@6.2.3 run ChangeProof.postman_collection.json --ignore-redirects --reporters cli,json --reporter-json-export newman-run.json
```

Use a different output filename for each run to keep all three reports. For either negative case, check that **JSON Schema** is the only failure. A connection error or missing assertion means the demo is incomplete.

## Replay all three cases

The [Postman example workflow](https://github.com/jajazpua/ChangeProof/actions/workflows/postman-example.yml) uses the checked-in collection and a temporary local port. A green run requires exactly the two expected schema failures, with the correct field and reason. The downloadable artifact includes the runnable example, the recorded sample reports and the current Newman JSON and JUnit XML files.

To repeat the workflow from this directory, use Python 3.12 and Node.js 24. Move any existing `results` folder aside before starting. The replay requires a new output directory.

```sh
npm ci --ignore-scripts --no-audit --no-fund
python -B replay.py
```

The [recorded sample](report.json) compares Python and Newman on the same three responses. The public replay runs Newman only and writes its observations to `results/replay.json`. The collection covers the required nested string in this example. It does not cover every JSON Schema keyword.
