# Hosted comparison evidence

[GitHub Actions run 50249134960](https://github.com/jajazpua/ChangeProof/actions/runs/50249134960) tested [comparison kit 5b59657](https://github.com/jajazpua/ChangeProof/commit/5b59657884a31d44f3acfc0198af9b12e6745dfc). The following files are byte-for-byte extracts from [artifact 17204919286](https://github.com/jajazpua/ChangeProof/actions/runs/50249134960/artifacts/17204919286). The artifact expires after 14 days.

| Variant | JUnit | Console output | Result |
| --- | --- | --- | --- |
| Original | [XML](baseline-junit.xml) | [Log](baseline-phpunit.log) | One failure in 18 tests, 167 assertions |
| Candidate fix | [XML](fixed-junit.xml) | [Log](fixed-phpunit.log) | 18 passed, 173 assertions |

The original ZIP has SHA-256 `00f3f4cb9454f24a10054e7652427796da5447c0f0d99b81839948c720c76851`. The [file manifest](SHA256SUMS.json) covers the four saved extracts. See [the comparison guide](../README.md) for scope and reproduction.
