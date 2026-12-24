# ChangeProof

> **Knolo Challenge #294 · ChangeProof Replay v3.1**
>
> Can a verified lookup still reach a client with a paragraph missing? [Try the experiment](https://changeproof-replay.russet-spark-1861.chatgpt.site/) or [watch the original 60-second parcel demo](https://changeproof-replay.russet-spark-1861.chatgpt.site/review.html).
>
> [Run Replay](pilots/knolo-294/README.md) · [Verify the review kit](pilots/knolo-294/CHECKS.md#review-a-specific-build) · [Inspect seven receipt proofs](pilots/knolo-294/evidence/proofs.json) · [Check the eighth lookup](pilots/knolo-294/evidence/runtime/proof.json) · [View the submission](https://github.com/HiveForensics-AI/knolo-core/issues/294#issuecomment-7981575491)

### Catch breaking MCP and OpenAPI changes before they reach your users.

**Independent, evidence-backed contract reviews for API teams, AI-agent developers and MCP maintainers.**

Compare two versions of a public or sanitized interface. Understand **what changed**, **which callers may be affected**, and **what to test before rollout** — with a reviewed, source-linked report instead of an opaque PASS/FAIL.

> **Service today:** supervised contract analysis and manual review. No unattended hosted analysis API or automated checkout. Share only public or sanitized material; pricing and delivery terms are agreed before paid work.

---

## Start with a $49 compatibility review

Preparing an API release or changing an MCP tool? Send **two versions of one OpenAPI or MCP contract** and name **up to three operations or tools** your callers rely on.

You get a short, evidence-linked report showing what changed, which callers may be affected, and what to test before rollout. The review is performed manually, with no GitHub account needed to request it on the website. This is a static contract review, not live testing or a guarantee of runtime compatibility.

**[Request the $49 review](https://changeproof-agent-checks.russet-spark-1861.chatgpt.site/quote)** · [Request via GitHub](https://github.com/jajazpua/ChangeProof/issues/new?template=quote-request.yml) · [See a sample report (PDF)](demo/stripe-openapi-sample-report.pdf)

$49 is the pilot price for this scope, subject to confirmation before work starts. Larger reviews are quoted separately. A request does not charge you. Use only public or sanitized definitions.

## A review you can act on

| You need to know… | ChangeProof can help you inspect… |
| --- | --- |
| **Will an MCP agent still call this tool?** | Tool additions/removals, newly required arguments, input/output schema changes, enum drift and advisory metadata. |
| **What changed in this OpenAPI release?** | Removed or added operations, request/response structure, required and nullable fields, referenced models and contract-level risk candidates. |
| **Where should the engineering team focus?** | The exact affected interface locations, before/after evidence, review priorities and targeted downstream tests. |

**Your deliverable:** a human-readable compatibility assessment with traceable findings, relevant input hashes when available, and practical verification steps. Structured JSON and an HTML report can be included when supported and agreed for the scoped engagement.

## Try a Postman check

A server can return HTTP 200 and still break a client. In this [runnable example](demo/postman/README.md), `GET /health` must return a string at `details.state`. Try a valid response, a missing field and a number where the string belongs. Only the valid response passes all four checks.

**[Postman collection](demo/postman/ChangeProof.postman_collection.json)** · [HTML report](demo/postman/report.html) · [JSON results](demo/postman/report.json) · [Newman runs in GitHub Actions](https://github.com/jajazpua/ChangeProof/actions/workflows/postman-example.yml)

The example runs on your own computer with synthetic data and no API key. The $49 review covers static contract analysis. For runtime testing, see the [separate Postman/Newman service](docs/API_REGRESSION_TESTING.md) and [request a scoped quote](https://github.com/jajazpua/ChangeProof/issues/new?template=runtime-test-request.yml).

## Preview the deliverable

**[Browse the reports and independent evidence](https://changeproof-agent-checks.russet-spark-1861.chatgpt.site/sample-report)** · **[Read the Rapatin case study](https://changeproof-agent-checks.russet-spark-1861.chatgpt.site/rapatin)**. In this historical OpenAPI comparison, a polling endpoint gained a required query parameter. The report links the two specifications and distinguishes the documented change from runtime behavior that was not tested.

**[View the one-page OpenAPI sample report (PDF)](demo/stripe-openapi-sample-report.pdf)**. This example uses public Stripe schemas; it is not a Stripe engagement or a live API test. The report identifies one contract change and makes its incomplete coverage explicit.

[![Preview of ChangeProof synthetic MCP and OpenAPI compatibility report](docs/assets/compatibility-demo-preview.svg)](demo/README.md)

**[Open the report demo](demo/README.md)** · [Inspect the synthetic JSON findings](demo/findings.json) · [Read the original sample](ChangeProof_Sample_Compatibility_Report.md)

*The preview is based on an existing **synthetic** sample with eight recorded findings. It demonstrates presentation and contract reasoning, not a live customer test, accuracy benchmark or proof of eight runtime failures. GitHub displays the HTML file as source; the demo guide explains how to open it locally.*

## Public evidence you can inspect

We publish the inputs, reasoning and limitations available for each case. These are **technical investigations and open-source contributions, not customer testimonials or vendor endorsements**.

| Case | Public evidence |
| --- | --- |
| **[MCP output compatibility](demo/mcp-output-compatibility/README.md)** — can one tool invalidate the entire catalog? | [Compare all 44 checks](https://changeproof-agent-checks.russet-spark-1861.chatgpt.site/mcp-output-compatibility). Eight of 22 synthetic scenarios changed outcome between MCP 2025-11-25 and 2026-07-28. All 44 decisions matched expectations in a private GitHub Actions run. |
| **API Platform #8873** — required MCP URI input | The [published schema](pilots/api-platform-8873/README.md) required `id`, yet omitting it returned an internal error. The [Symfony comparison](pilots/api-platform-8873-comparison/README.md) reproduced the failure and [passed all 18 MCP tests with a candidate patch](https://github.com/jajazpua/ChangeProof/actions/runs/50249134960). The result covers one pinned test class. |
| **UniFi Network API** — version 10.4.57 → 11.0.97 | [OpenAPI compatibility report](ChangeProof_UniFi_68_Validated_Pilot_Report.md) identifying the switch-stack response migration and related model changes. Static analysis; no confirmed production client failure. |
| **Immich #28325** — deprecated audio-codec value removed | [Scoped OpenAPI case](pilots/immich-28325/README.md): recorded offline ChangeProof staging run and independent schema checks. One enum removal affects two request fields; no live server or client failure is claimed. |
| **Apache ShenYu** — MCP contract changes | [Synthetic MCP fixture](pilots/shenyu-7935/README.md): a ShenYu contributor [reported 38 passing verifier checks](https://github.com/apache/shenyu/issues/7935#issuecomment-6623267476). Separately, the CodeRifts author [reported that the fixture exposed four errors in their checker, corrected in 8.8.2](https://github.com/apache/shenyu/issues/7935#issuecomment-6559753392). [Upstream PR #8309](https://github.com/apache/shenyu/pull/8309). Neither result is a live integration test or a rerun of the private engine. |
| **Denkeeper** — descriptor drift | [Synthetic MCP fixture and analysis](pilots/denkeeper-583/README.md) covering schema, output and annotation changes; a [RugSnare maintainer independently ran the fixture verifier and reported 44 passing checks](https://github.com/Temikus/denkeeper/issues/583#issuecomment-7329772108). The project also [credits this scenario in its client-impact tutorial](https://github.com/Paraphern/rugsnare/blob/f4388c449243084dc3479885edef664ae3c3403b/repro/client-impact/README.md). Not a Denkeeper runtime test or endorsement. |
| **Playwright MCP** — schema export audit | [Manual source-linked review](https://github.com/jajazpua/ChangeProof/blob/415a46e13ab2c132ecfde931ddb7ecf5f081117b/pilots/playwright-mcp-1828/README.md); **not** a ChangeProof engine run. |

**[View the complete evidence and case-study index](docs/PUBLIC_EVIDENCE.md)** · [How evidence is checked](docs/VERIFICATION.md)

## Choose the right engagement

| | **Free compatibility pilot** | **Scoped paid review** |
| --- | --- | --- |
| **Best for** | One focused question about two public/sanitized MCP or OpenAPI versions. | A release or migration decision. Start with the $49 scope above; larger reviews are quoted separately. |
| **Scope** | A limited supervised assessment, subject to suitability and capacity. | Agreed deliverables, comparison boundaries and report format before work starts. |
| **How to start** | **[Request a free pilot](https://changeproof-agent-checks.russet-spark-1861.chatgpt.site/pilot)** | **[Request a quote on our website](https://changeproof-agent-checks.russet-spark-1861.chatgpt.site/quote)** or [use GitHub](https://github.com/jajazpua/ChangeProof/issues/new?template=quote-request.yml) |

**Need a price?** Describe the contract type, two versions (or public repository revisions), the change you are planning, and the question the review should answer. We will scope the work and agree a price and delivery terms manually. A quote request does not create an order or collect payment.

## How it works

1. **Tell us the decision.** For example: “Can existing clients safely adopt this OpenAPI update?” or “Will an old agent call the new MCP tool schema?”
2. **Provide a BEFORE and AFTER definition.** Public or sanitized JSON/YAML, release links or revision identifiers are sufficient for initial scoping. No credentials or production access.
3. **Confirm scope and price (if paid).** The review is performed under owner supervision; findings are checked before delivery.
4. **Use the evidence.** Receive a scoped report and focused test recommendations. Validate actual application behavior with your own integration tests.

## Straight answers

**Is this a SaaS or an automated MCP endpoint?**  
Not yet. ChangeProof currently offers an owner-supervised analysis workflow, with manually reviewed requests and results.

**Does a HIGH finding prove production breakage or a security vulnerability?**  
No. Findings identify structural risks and review priorities. Runtime behavior, permissions and downstream failures require their own tests.

**Can you guarantee that generated SDKs will compile?**  
No. OpenAPI changes can suggest risks for generated clients, but generator-specific type-system compatibility and compiled SDK behavior must be tested separately.

**Can I send private contracts or credentials through GitHub Issues?**  
No. GitHub Issues are public. Share only public or sanitized material; do not post tokens, personal data, confidential API definitions or payment details.

---

### Have an MCP or OpenAPI change to review?

**[Get a scoped compatibility review & quote](https://changeproof-agent-checks.russet-spark-1861.chatgpt.site/quote)** · [GitHub quote alternative](https://github.com/jajazpua/ChangeProof/issues/new?template=quote-request.yml) · [Try a focused free pilot](https://changeproof-agent-checks.russet-spark-1861.chatgpt.site/pilot) · [Explore the technical evidence](docs/PUBLIC_EVIDENCE.md)

<sub>ChangeProof is a proprietary, owner-operated analysis product. This repository publishes product information and selected evidence, not the private backend. SHA-256 values identify the exact supplied bytes, not their upstream authenticity.</sub>
