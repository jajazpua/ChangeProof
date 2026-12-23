# Test a status change from both sides of an API

A client requests archived orders and a server adds a new paused state. One change can invalidate an old request. The other can break a strict decoder even when every server response matches the new contract.

## Run a two-direction check

Save this as `orders.mjs` and run `node orders.mjs`. The script uses synthetic values and makes no network requests.

```js
import assert from 'node:assert/strict';

const oldFilter = ['open', 'paid', 'archived'];
const newFilter = ['open', 'paid'];
const oldResponse = ['open', 'paid'];
const newResponse = ['open', 'paid', 'paused'];

function unsupported(sent, accepted) {
  return sent.filter(value => !accepted.includes(value));
}

assert.deepEqual(unsupported(oldFilter, newFilter), ['archived']);
assert.deepEqual(unsupported(newResponse, oldResponse), ['paused']);
assert.deepEqual(unsupported(['paid'], newFilter), []);
assert.deepEqual(unsupported(['paid'], oldResponse), []);
console.log('4 checks passed');
```

## Interpret the result

| Direction | Fixture | What to check next |
| --- | --- | --- |
| Old client to new server | `GET /orders?status=archived` | Can an installed client still export historical data? |
| New server to old client | `{"status":"paused"}` | Does the decoder fail, silently drop the order or choose a safe fallback? |
| Shared control | `paid` | Both directions should accept the unchanged value. |

Four passing assertions here reproduce two expected incompatibilities. They do not certify a deployment. This example only handles flat lists of string values. An actual OpenAPI comparison must also account for references, parameter location, serialization and the effective schema.

[Walk through the OpenAPI example](https://changeproofapi.com/openapi-regression-testing?utm_source=github) · [Try a three-request control](https://changeproofapi.com/api-breaking-change-testing?utm_source=github) · [Check the returned order ID in Postman](https://changeproofapi.com/postman-api-testing-service?utm_source=github)
