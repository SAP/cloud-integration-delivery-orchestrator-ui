import type { DrDriftReport } from './model'

// Refreshing keeps the DR's source tenant and transport mode and needs the bound
// topology (RFC 032 P2 Decision 5), so these drifts can only be resolved by
// recreating the delivery request.
export function driftRequiresRecreate(drift: DrDriftReport | null | undefined): boolean {
  if (!drift?.computed) return false
  if (drift.unavailable === 'TOPOLOGY_DELETED') return true
  return drift.changes.some(c => c.kind === 'SOURCE_TENANT_CHANGED' || c.kind === 'TRANSPORT_MODE_CHANGED')
}
