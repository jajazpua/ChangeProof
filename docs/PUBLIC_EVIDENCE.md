# Public evidence and technical case studies

[← ChangeProof overview](../README.md) · **[Request the $49 compatibility review](https://changeproofapi.com/quote?plan=professional&utm_source=github)** · [See a sample report (PDF)](../demo/stripe-openapi-sample-report.pdf)

ChangeProof publishes inspectable MCP/OpenAPI compatibility research. **These are different kinds of evidence, not a list of paying customers, third-party certifications or production deployments.** A source-anchored audit, a synthetic test fixture and a ChangeProof-generated report answer different questions.

Version labels identify each recorded run or experimental build. Older reports are historical evidence, not descriptions of the current build or a release timeline.

## Evidence at a glance

| Case | Evidence type | Main technical result | Scope |
| --- | --- | --- | --- |
| **[MCP output compatibility](../demo/mcp-output-compatibility/README.md)** | Synthetic regression inspired by Go SDK #1188 · Private GitHub Actions run | All 44 outcomes matched expectations. One nullable array declaration invalidated the older tool list. | [Interactive report](https://changeproofapi.com/mcp-output-compatibility?utm_source=github) · Static checks only. No live SDK or server tests. |
| **[Umbraco CMS MCP Editor #476](../pilots/umbraco-476/README.md)** | Independent replay of one parser across [PR #483](https://github.com/umbraco/Umbraco-CMS-MCP-Editor/pull/483) | [11/12 → 12/12](https://github.com/umbraco/Umbraco-CMS-MCP-Editor/issues/476#issuecomment-8137805536) on status and warning count. Only `{}` went from one warning to zero. All 12 return values stayed the same. | Synthetic inputs, offline. No live CMS or integration tests. [Case study (PDF)](../pilots/umbraco-476/ChangeProof_Umbraco_476_Case_EN.pdf) · [Regression ZIP](../pilots/umbraco-476/ChangeProof_Umbraco_476_Regression.zip) |
| **[Postman response example](../demo/postman/README.md)** | Synthetic HTTP responses and an exported Postman collection | Newman accepted a string and rejected a missing field and an incorrect type at `details.state`. All three responses returned HTTP 200. | The public replay checks the collection on localhost. [Recorded results](../demo/postman/report.json) include the separate Python run. |
| **[Pickup reservation retries](../demo/pickup-retries/README.md)** | Synthetic HTTP fixture and Newman regression | All 13 reference scenarios passed (61 requests, 374 assertions). Four deliberate defects triggered all 10 expected assertion failures. | Localhost fixture with audit readback. [CI run on December 26, 2026](https://github.com/jajazpua/ChangeProof/actions/runs/51924622513) · [Archived evidence ZIP](../demo/pickup-retries/evidence/changeproof-pickup-retries-51924622513-1.zip) |
| **[API Platform #8873](../pilots/api-platform-8873-comparison/README.md)** | Schema checks and Symfony/MCP regression tests | The schema requires `id`. A call without it returned `-32603` instead of `-32602`. [Archived log for run 49457998946](https://github.com/jajazpua/ChangeProof/blob/5b59657884a31d44f3acfc0198af9b12e6745dfc/pilots/api-platform-8873-comparison/historical/phpunit.log) | The candidate [passed all 18 tests](https://github.com/jajazpua/ChangeProof/actions/runs/50249134960) in the pinned MCP class. [Archived comparison](https://github.com/jajazpua/ChangeProof/blob/3ec58c6301e5970322a18395f21eb5e8e0c49615/pilots/api-platform-8873-comparison/hosted/README.md) · [Strict MCP results](https://github.com/jajazpua/ChangeProof/blob/a603e233ec46a104194fc557246ae415c166ff45/pilots/api-platform-8873-comparison/strict/hosted/51880654040/README.md) · [Comparison workflow](https://github.com/jajazpua/ChangeProof/actions/workflows/api-platform-8873-compare.yml) |
| **[UniFi Network API — 10.4.57 → 11.0.97](../ChangeProof_UniFi_68_Validated_Pilot_Report.md)** | Existing ChangeProof engine + semantic review of supplied OpenAPI versions | Required switch-stack `members` → `units` representation change; related LAG and model changes | Static contract findings; client/runtime breakage not verified |
| **[Immich #28325](../pilots/immich-28325/README.md)** | Recorded ChangeProof staging run + independent source and schema checks | Deprecated `libopus` enum value removed; two request-side impact locations from one change | One PUT operation and 48 referenced schemas; runtime and downstream clients not tested |
| **[Apache ShenYu #7935](../pilots/shenyu-7935/README.md)** | Synthetic MCP `tools/list` fixtures, recorded ChangeProof V1.2.3 results + independent verifier | New required input, expanded output enum and changed annotation analyzed separately | Synthetic regression contribution, not a deployed ShenYu integration |
| **[Denkeeper #583](../pilots/denkeeper-583/README.md)** | Synthetic MCP snapshots + independent offline verifier | Descriptor/annotation drift, required input and output-only change that a proposed hash omits; 44 scoped local checks recorded | Not a Denkeeper runtime test or a ChangeProof engine execution |
| **[Microsoft Playwright MCP #1828](https://github.com/jajazpua/ChangeProof/blob/415a46e13ab2c132ecfde931ddb7ecf5f081117b/pilots/playwright-mcp-1828/README.md)** | Manual source-anchored technical review | Defaulted inputs potentially advertised as required, conditional side effects and numeric-validation gaps; 14 source anchors | No live MCP execution; review stored on a separate evidence branch |
| **[1platformlabs #84](../pilots/1platformlabs-84/REPORT.md)** | Read-only inspection of public contract-drift evidence and deployment workflow | Published documentation contract is stale relative to the newer API artifacts; proposes reviewed spec refresh | Not a full independently executed before/after ChangeProof comparison |

## MCP output compatibility across two protocol versions

[All 44 decisions](../demo/mcp-output-compatibility/README.md) · [Interactive report](https://changeproofapi.com/mcp-output-compatibility?utm_source=github) · [Go SDK #1188 discussion](https://github.com/modelcontextprotocol/go-sdk/issues/1188#issuecomment-7946568787)

A tool that returns a list can affect discovery of every other tool. We tested 22 synthetic cases against each of two MCP versions. Four cases worked under both versions, eight only under 2026-07-28, and ten under neither. Wrapping the array in an object passed both versions. Existing consumers of a raw array would need to handle that change.

The private ChangeProof run recorded 16 acceptances and 28 expected rejections. The report shows the result for each version and the reason for each rejection. It does not measure the failure rate of deployed tools.

## API Platform — required MCP URI input

[Control case and public verifier](../pilots/api-platform-8873/README.md) · [Upstream fix](https://github.com/api-platform/core/commit/87e14ee723dd901cc5ce890e4e4c9d414a78b5b3) · [Follow-up in issue #8873](https://github.com/api-platform/core/issues/8873#issuecomment-7725179854)

**Question:** Does the fix make the URI identifier `id` required in the tool's advertised input schema?

**Recorded result:** Isolated execution of the original PHP factories at the parent and fixed commits, using controlled dependencies, confirmed that `id` becomes required while its existing property definition is preserved. The archived ChangeProof v1.2.4 build reported `REQUIRED_ADDED`; reverse and unchanged controls also passed.

**Reproduce:** The public package contains the before/after schemas, provenance, a recorded analyzer result and an independent schema verifier. Its checks demonstrate the missing-`id` witness and compatibility direction without executing the proprietary analyzer.

The [Symfony comparison](../pilots/api-platform-8873-comparison/README.md) used the upstream `get_item_by_id` fixture. The baseline reproduced the missing-`id` failure with 18 tests and 167 assertions. With the candidate patch, that case returned the expected `-32602` locally and in GitHub Actions. Both historical copies retain the 15 deprecations reported during the full fixture scan.

[Strict run 51880654040](https://github.com/jajazpua/ChangeProof/actions/runs/51880654040) restricted filter registration to the seven MCP resources. The candidate passed all 18 tests with 173 assertions and no warnings or deprecations. Adding `AgentApi` as an eighth resource triggered one direct deprecation and made PHPUnit exit with code 1 as required. All three copies recorded zero indirect deprecations.

These checks cover a pinned test environment. They do not establish behavior on a deployed API or imply upstream endorsement.

## Featured: UniFi — a real OpenAPI version comparison

[Read the detailed report](../ChangeProof_UniFi_68_Validated_Pilot_Report.md)

**Question:** Which published contract changes should API consumers inspect before moving from 10.4.57 to 11.0.97?

**Evidence:** The supplied JSON contracts, recorded input SHA-256 values, schema paths and recommended downstream tests. The report records **42 granular findings: 9 HIGH-priority candidates and 33 REVIEW items**. Several findings describe the *same underlying migration*; they are not 42 independently demonstrated application failures.

**Primary change:** `IntegrationSwitchStackDto.members` is no longer represented as before; the candidate uses a required `units` collection with a different referenced item model. Strict/generated clients relying on the old representation may need attention.

**Boundary:** These are definition-level findings from the existing ChangeProof pipeline and semantic review. No specific production consumer failure is established.

## Apache ShenYu — a reproducible MCP regression contribution

[Fixture README](../pilots/shenyu-7935/README.md) · [Findings](../pilots/shenyu-7935/REPORT.md) · [Upstream issue](https://github.com/apache/shenyu/issues/7935) · [Submitted PR #8309](https://github.com/apache/shenyu/pull/8309)

The fixture makes compatibility *direction* explicit:

- **Inputs:** an optional `workspace_id` becomes required. Previously valid callers may fail under the new schema.
- **Outputs:** a `status` enum gains `paused`. Strict older output consumers may reject the new value.
- **Annotations:** `readOnlyHint` changes, which calls for policy review rather than an automatic runtime-safety conclusion.
- **Controls:** changed object key order should not imply a structural change; complex schema composition must produce a qualified, limited conclusion.

Recorded results came from the existing ChangeProof V1.2.3 module; an independent script checks the fixture facts and witnesses. The publicly linked PR is a **submitted contribution**, not evidence of a merged upstream change or maintainer endorsement.

**Independent verification** — A ShenYu contributor [reported 38 passing verifier checks](https://github.com/apache/shenyu/issues/7935#issuecomment-6623267476) on the synthetic fixture. These checks did not exercise a live integration or rerun the private ChangeProof engine.

### CodeRifts CLI

**Four defects identified through independent use of ChangeProof regression fixtures.**

A CodeRifts developer tested the public [ChangeProof MCP regression snapshots](https://github.com/jajazpua/ChangeProof/tree/11bb0c33d70e0211e5649c27566da7069c0f0824/pilots/shenyu-7935/snapshots) and reported four defects in CodeRifts CLI 8.8.1. The developer confirmed that all four were fixed in version 8.8.2.

The fixture exposed both missed compatibility risks and unnecessary warnings.

| Test scenario | CodeRifts 8.8.1 | CodeRifts 8.8.2 |
|---|---|---|
| Unsupported schema composition (`allOf` / `not`) | Incorrectly returned success | Reports `ANALYSIS_FAILED` with exit code 1 |
| JSON key ordering | Incorrectly reported contract drift | Reports an unchanged definition |
| Output enum expansion | Missed the new `paused` value | Flags the change for review because strict consumers may reject it |
| Annotation-only change | Classified a `readOnlyHint` change as breaking | Reports the metadata change separately while preserving drift detection |

**Why it matters**

Compatibility checks need to distinguish changes that can break existing consumers from metadata changes, formatting differences and unsupported schema constructs. These regression cases helped an external developer improve that distinction in a released CLI.

**Evidence and scope**

CodeRifts published the CLI results and confirmed the fixes. ChangeProof supplied the synthetic regression inputs. The reported results cover the tested contract snapshots. ChangeProof did not independently rerun the CodeRifts CLI.

The developer also documented a remaining wording issue involving an existing optional parameter becoming required.

[Developer's public confirmation](https://github.com/apache/shenyu/issues/7935#issuecomment-6559753392) · [Original regression fixture](https://github.com/jajazpua/ChangeProof/tree/11bb0c33d70e0211e5649c27566da7069c0f0824/pilots/shenyu-7935) · [Technical findings](https://github.com/jajazpua/ChangeProof/blob/11bb0c33d70e0211e5649c27566da7069c0f0824/pilots/shenyu-7935/REPORT.md)

## Denkeeper — drift and safety-metadata controls

[Fixture README](../pilots/denkeeper-583/README.md) · [Technical report](../pilots/denkeeper-583/REPORT.md) · [Upstream discussion](https://github.com/Temikus/denkeeper/issues/583)

A public/synthetic fixture checks six controlled changes, including `readOnlyHint: false → true`, an added required input, and an output enum expansion. The recorded independent offline verification passed **44 scoped checks**.

**Independent report:** A [RugSnare maintainer independently ran the fixture verifier and reported 44 passing checks](https://github.com/Temikus/denkeeper/issues/583#issuecomment-7329772108). The project also [credits this scenario in its client-impact tutorial](https://github.com/Paraphern/rugsnare/blob/f4388c449243084dc3479885edef664ae3c3403b/repro/client-impact/README.md). This confirms the reported fixture-verification result; it is not a Denkeeper runtime test, a private-engine rerun or an endorsement.

**Important observation:** the proposed descriptor hash over name, description, input schema and annotations misses changes confined to `outputSchema`. This is a finding about the proposal's field selection, **not proof of a real Denkeeper exploit or runtime defect**. The package was prepared after the issue author welcomed a fixture; this is not a commercial engagement.

## Playwright MCP — source-anchored review, not an engine benchmark

[Read the source review](https://github.com/jajazpua/ChangeProof/blob/415a46e13ab2c132ecfde931ddb7ecf5f081117b/pilots/playwright-mcp-1828/README.md) · [Machine-readable anchors](https://github.com/jajazpua/ChangeProof/blob/415a46e13ab2c132ecfde931ddb7ecf5f081117b/pilots/playwright-mcp-1828/evidence.json) · [Upstream issue #1828](https://github.com/microsoft/playwright-mcp/issues/1828)

The source audit identifies five defaulted tool arguments across four tools and their schema-export path, plus advisory annotation mappings that compress conditional file-writing behavior. Fourteen source lines are indexed as evidence anchors, **not fourteen distinct defects**.

The report proposes focused acceptance tests for `tools/list` and actual argument parsing. No live server/tool execution or ChangeProof engine run is claimed.

## 1platformlabs — public workflow and specification drift triage

[Read the review](../pilots/1platformlabs-84/REPORT.md) · [Upstream issue #84](https://github.com/1platformlabs/1platform-api-developer/issues/84)

A read-only investigation found that the site serves committed versioned OpenAPI files while a drift workflow reports changes without updating those files. The recommended remediation is a reviewed specification-refresh PR, with verification after merge. Some full before/after counts come from the upstream comparator rather than our independent execution, as the report explains.

## Visual HTML demonstration — report presentation

**[View the preview and standalone HTML instructions](../demo/README.md)** · **[Read the complete HTML source](../demo/ChangeProof_Compatibility_Demo.html)** · **[Inspect JSON findings](../demo/findings.json)**

The HTML layout re-presents the existing synthetic sample: 8 finding records (7 HIGH review-priority, 1 REVIEW), with explicitly stated scope, SHA-256 values and recommended follow-up tests. It is **not** a new engine run, customer report or live integration test. GitHub does not render HTML files as hosted webpages; follow the guide to open the file locally.

## Synthetic demo — what a ChangeProof-style finding looks like

[View the sample MCP/OpenAPI report](../ChangeProof_Sample_Compatibility_Report.md)

The demo is explicitly synthetic. A simple illustrative input-contract change:

| Before | After | Interpretation |
| --- | --- | --- |
| `required: ["query"]` | `required: ["query", "workspace_id"]` | Existing callers omitting `workspace_id` are breaking candidates under the new schema |

This table illustrates contract reasoning; it is **not** a measured production failure.

## How to interpret the evidence

- **Structural evidence:** exact JSON fields, types, required arrays, references and metadata differ.
- **Compatibility direction:** the kinds of old/new callers and consumers that may be affected, subject to schema semantics and stated assumptions.
- **Reproducibility:** public snapshots, source links, inputs, hashes or scripts as available in each specific report.
- **Explicit unknowns:** runtime behavior, service availability, permissions, upstream provenance and particular consumer failures require independent validation.
- **No endorsements implied:** upstream issues/PRs identify technical discussions, not customers, partners or acceptance of ChangeProof.

## Request a review

[Starter ($19)](https://changeproofapi.com/quote?plan=starter) covers one specification in one version. Standard ($29) compares one operation or tool across two versions. [Professional ($49)](https://changeproofapi.com/quote?plan=professional&utm_source=github) covers up to three operations or tools in one contract across two versions.

Share only public or sanitized material. We confirm the scope, price and delivery date manually before work starts. There is no online checkout.

[Compare plans](https://changeproofapi.com/pricing?utm_source=github) · [See a sample report (PDF)](../demo/stripe-openapi-sample-report.pdf) · [Request a quote on GitHub](https://github.com/jajazpua/ChangeProof/issues/new?template=quote-request.yml)
