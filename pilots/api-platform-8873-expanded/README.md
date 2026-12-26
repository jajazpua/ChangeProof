# API Platform #8873 — four positive MCP regressions

The [comparison workflow](../../.github/workflows/api-platform-8873-compare.yml) runs on changes to the comparison kit, these checks or the workflow on `main` and `verify/api-platform-8873-compare`. It also supports manual runs. After the [historical comparison](../api-platform-8873-comparison/README.md) succeeds, the job runs four additional PHPUnit cases on both the baseline and the patched copy.

1. Call `get_item_by_id` with `cp-demo-alpha` and check the returned identifier.
2. Repeat with `cp-demo-123` to cover an identifier containing digits.
3. Alternate two distinct identifiers in one session and check each response for stale data.
4. Check that discovery still advertises the same schema with a required string `id` after a valid call.

[The runner](expanded.py) inserts [the cases](PositiveCases.inc) in each disposable test class and restores the original file after execution. The job requires a successful PHPUnit exit, the exact four case names, no skipped or failed tests, minimum assertion counts, and matching test sources and per-case counts across both copies.

The comparison artifact contains `expanded/expanded-result.json`, separate JUnit reports and the PHPUnit logs. Check the final job status and both sets of results. The historical 18-test comparison and the independent strict MCP check remain separate from these four cases.

Run the JUnit guard tests offline from the repository root with Python 3.12.

```bash
python -B -m unittest discover -s pilots/api-platform-8873-expanded -p test_expanded.py -v
```

The guard tests use synthetic JUnit data. The PHP cases exercise the pinned Symfony fixture without calling a deployed API.
