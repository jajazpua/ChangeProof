# Pickup retry contract · v1.0

This fictional service holds and releases pickup capacity. The contract below is specific to this fixture. Real teams must agree on key scope, response replay, expiry, effects and failure semantics before testing. There are three operations.

| Method and route | Request | Observable result |
|---|---|---|
| POST /v1/pickups | Exactly `{"slot":"AM","units":2}` in shape. Slot AM or PM, integer units 1–5. | 201 and an immutable booking snapshot containing id, slot, units and state held. |
| POST /v1/pickups/{id}/release | Empty JSON object | 200 and a snapshot with state released. No booking gives 404. A new attempt on a closed booking gives 409. |
| GET /v1/audit | No body | 200 with the ordered booking list, the sum of signed unit changes and all queued events in order. |

Every request carries a fresh scenario's `X-Lab-Run` UUID and a nondecreasing integer `X-Lab-Tick` in virtual seconds. CP12 uses two independent UUIDs in the same folder. A lab UUID partitions synthetic state. It has no authentication or authorization function. All responses use application/json. No actual event is sent. A booking adds a positive unit delta and one held event. Release adds the inverse delta and one released event. Replays add neither. The ledger and event list live separately from the reply cache in the same process. Their agreement cannot prove external delivery or durable storage.

## Key semantics and time

- Both writes require a nonblank `Idempotency-Key`. The namespace is the run plus the full POST path, including the booking ID. Leading and trailing whitespace is trimmed. The same input under a new key represents a distinct intent on create.
- Missing keys return 400. Invalid input returns 422 without binding a key. Compare typed slot and units after JSON parsing, ignoring field order. Do not coerce a string quantity. A valid payload change on an active key returns 409 and preserves the first snapshot.
- A first success includes `X-Replayed: false`. Retrying the same intent before expiry yields the original status and body with `X-Replayed: true`. The creation snapshot can say held after a release. The audit must still show released.
- The first commit opens a fixed 60-second window. At and after its deadline the fixture returns 410 and keeps the booking intact. Reading a cached result cannot refresh the deadline. Error replies, pending responses and audit reads omit X-Replayed.
- For a fresh creation, `X-Lab-Fault` can select a deterministic interruption. `before` returns 503 and writes nothing. `after` commits, then masks the reply with 504. `defer` returns 202 and schedules one commit at tick + 2. A matching pending retry returns 409 with Retry-After in seconds. A different pending payload returns a key conflict. Each subsequent request advances the virtual clock before dispatch, including an audit at the due tick. No sleep or external clock is required.

## Deciding whether a retry was safe

1. Confirm status, JSON media type, decoding, the replay flag and any retry delay. Check exact expected objects, their types and arrays. Five assertions run on a write and eight on an audit.
2. Inspect bookings, signed unit balance and queued events independently. Matching aggregate counts alone would miss the wrong booking ID, slot, order or event type.
3. Reconcile the named assertions with the actual raw response bytes and JUnit cases. The verifier rejects a missing, skipped or repeated check. It independently checks the exact wrong values from each control. A 504 is expected only on the designated step. A transport error never qualifies as that response.
4. Keep the unsuccessful Newman exits. The outer verifier checks the experiment. It does not overwrite Newman JSON or JUnit. Report the number of affected cases separately from the number of assertions.

## Extending the service

Use a customer-authorized test system only after agreeing on the operations, keys, lifecycle, readback channel, sanitized examples and acceptance criteria. For a customer without an accessible audit view, label unobservable effects as unverified. Document every unrun case and its reason. Set a separate scope for additional operations.

No schema inference or generic OpenAPI validation runs here. The collection format check uses Postman's v2.1 Draft 4 schema, independently of the application tests. Exact response equality covers these fixtures only. Unspecified constructs such as arbitrary JSON Schema references, conditional schemas, unions and format validation have no generic support. The model does not simulate multi-process races, database recovery, long-running network partitions, load, external message delivery, payment settlement or access control. The unit suite includes a pair of overlapping loopback requests. The delayed case uses virtual time.
