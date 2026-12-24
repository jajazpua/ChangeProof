// SPDX-License-Identifier: Apache-2.0
// Intentionally unchanged consumer contract for all three synthetic servers.
export function legacyReader(value) {
  return value.eta.toUpperCase();
}
