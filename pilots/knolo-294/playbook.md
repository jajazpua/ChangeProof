# ChangeProof • Replaying MCP calls across a release

Use complete tools/list snapshots from one server and authorization scope. Follow every page. Replay sanitized tools/call arguments locally without executing the tools. Keep identical JSON values, even when the client could coerce them. An accepted request can still produce an unreadable response.

Order matters. First establish the old request was allowed. Then test tool availability and candidate input validation. Finally compare a successful candidate's structuredContent with the old reader's schema. Report the smallest failing witness alongside a passing control. Record which calls you sampled. A passing sample says nothing about calls you did not try.

## cptoolgone • Removed tool

A previously valid call names a tool absent from the candidate's complete catalog. Verify the account, permissions and pagination first. A filtered list can imitate a removal. A similar new description does not redirect clients that use the original name.

In the parcel example, the old zone call cannot be dispatched by name. Keep a forwarding alias with the original input and output shapes while clients migrate, or announce the removal as a breaking release. Recheck the old name against both lists. Never automatically retry a state-changing operation on the replacement tool.

## cprequired • New required argument

An existing request omits a field the candidate now requires. Confirm the exact missing property in the validation error. Distinguish absence from explicit null. A JSON Schema default alone does not populate a request.

The previous quote caller knows no country. Guessing one can change the price. Preserve the old behavior where unambiguous or offer a separately versioned tool. Test omitted, valid and explicitly null inputs. Ensure the old request gets the same units and destination semantics after any fix.

## cpenum • Narrowed enum

Run the same call with each formerly accepted value. If one value fails and another passes, the impact is selective. Preserve spelling and case. Check nested constraints before assuming the entire tool was retired.

The label printer needs zpl. The pdf call still works but produces a different format. Preserve zpl on the old interface or migrate the printer first. Keep pdf as a positive control and svg as an already-rejected control. Silent format substitution can pass schema validation while breaking the caller.

## cptype • Identifier type changed

Keep the wire value intact. A string of digits may be an opaque identifier. Parsing it as a number can collapse distinct keys or discard leading zeros. Disable validator coercion before comparison.

The old track call carries "0012". An integer-only input rejects it. Test "0012", "12" and 12 separately and check which records they identify. Retain the string field or version the interface. Do not suggest automatic numeric conversion without a documented mapping and collision checks.

## cpresult • Nullable result breaks an older reader

A request can pass both input schemas even when the caller cannot read the answer. Validate the old structuredContent against the old outputSchema. Check the candidate sample against its own schema first, then pass it unchanged to the old reader. This separates a malformed provider response from a consumer regression.

The status tool can now return {"eta":null} while a parcel is pending. A reader expecting a string fails even though the new provider contract permits null. Preserve the old representation if it remains truthful, or version the result and migrate readers before widening it. Never invent a delivery date. Test pending and scheduled parcels. Text fallback does not repair a typed reader.

## cpstable • Surviving call

Keep a passing request that exercises the same tool and field as a failing one. This controls for overbroad warnings. Record which layer passed. An input-only check cannot establish output compatibility, execution success or business equivalence.

The old pdf label request still validates. Pair it with the rejected zpl request. Report the impact on zpl callers alone. After a fix, require both formats to pass and inspect the rendered documents separately before making a claim about printer behavior.

## cpinvalid • Invalid baseline request

Validate each witness against the old catalog before attributing a failure to the release. Quarantine a request rejected by the baseline. Investigate stale traces, mismatched versions or undocumented server behavior. Do not include that request in the count of newly broken calls.

The svg label request was never allowed by the old schema. Keep it as a negative control alongside pdf and zpl. If the old server actually accepted svg, record a discrepancy between implementation and contract and obtain a documented example before revising the baseline.

## cpknolo • Follow the runtime chain in Knolo

To compare two local Knolo MCP releases, hold the image bytes, policy, principal, query and dependencies fixed. Capture tools/list, including input schemas. In the basic four-tool configuration, inspect the fields clients consume even when no outputSchema is advertised. Save expected fields from a known working version before trying the candidate.

Read the image ID and state root from knolo_status. Use that ID in knolo_search. Give knolo_get the hit's object ID, image ID and state root unchanged. Check the fetched section and ensure knolo_verify reports the same root and byte digest. For a text-only reader, parse the JSON in the text block and compare it with structuredContent at each step. Compare stable fields across releases. Receipt IDs, timing and session metadata can vary.

For long documents, resume at the end byte returned by the server. Never use JavaScript string length as the byte cursor. For example, "café " takes six UTF-8 bytes and five JavaScript code units. Choose a cap that lands inside the next emoji, then concatenate the returned pages and check the original text. A changed tool description alone does not establish caller failure.
