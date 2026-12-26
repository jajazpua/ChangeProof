# API regression testing with Postman and Newman

A separately scoped, supervised service for checking actual HTTP responses against agreed expectations in a customer-authorized test environment. Runtime testing requires a separate quote. The $19, $29 and $49 [static reviews](../README.md#choose-a-compatibility-review) cover contract analysis only.

## Scope and delivery

- Agree endpoints, methods, expected status codes, response media types, JSON parsing and supported JSON Schema constraints before work.
- Start with up to three selected operations and agreed positive/negative cases. Larger scopes require a separate quote.
- Use a local mock or explicitly authorized staging environment. No production writes, destructive tests, load tests or security testing are included.
- Deliver an importable Postman collection, Newman execution results (JSON and JUnit), a readable HTML summary and reproduction instructions, as agreed.
- The minimum charge is $19. We confirm the price and delivery date manually before work starts. There is no online checkout.

## Acceptance criteria

Each agreed case must be executed or explicitly marked not run with a reason. Report actual assertion outcomes and exit codes; an API defect is a finding, not a reason to relabel a failed assertion as passing. Unsupported schema features must be disclosed rather than silently skipped. A successful test run does not establish compatibility for untested operations or clients.

## Demonstrated evidence

The [synthetic example](../demo/postman/README.md) checks GET /health on localhost using Newman 6.2.3. All three responses return HTTP 200.

| Response | Assertions | Failed | Newman exit |
| --- | ---: | ---: | ---: |
| Valid string | 4 | 0 | 0 |
| Missing details.state | 4 | 1 | 1 |
| Number instead of string | 4 | 1 | 1 |

[Collection](../demo/postman/ChangeProof.postman_collection.json) · [JSON results](../demo/postman/report.json) · [HTML report](../demo/postman/report.html) · [Successful GitHub Actions run](https://github.com/jajazpua/ChangeProof/actions/runs/50249937849)

The public demonstration is synthetic, not a live customer engagement. The private engine is not distributed here.

## Request a quote

Use the [GitHub runtime-testing request](https://github.com/jajazpua/ChangeProof/issues/new?template=runtime-test-request.yml). Share only public or sanitized descriptions; never post credentials, personal information or confidential endpoint details. Any authorized access is arranged separately.
