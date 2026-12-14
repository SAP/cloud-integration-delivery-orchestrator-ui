import { describe, expect, it } from 'vitest'
import { driftRequiresRecreate } from './drift'
import type { DrDriftReport } from './model'

const base: DrDriftReport = { computed: true, snapRevision: 1, nowRevision: 2, changes: [] }

describe('driftRequiresRecreate', () => {
  it('is false without a computed drift', () => {
    expect(driftRequiresRecreate(null)).toBe(false)
    expect(driftRequiresRecreate({ computed: false, changes: [] })).toBe(false)
  })

  it('is false for drifts a refresh can absorb', () => {
    expect(driftRequiresRecreate({ ...base, changes: [{ kind: 'MEMBERS_ADDED', stage: 'prod', tenants: ['p'] }] })).toBe(false)
    expect(driftRequiresRecreate({ ...base, changes: [{ kind: 'EXIT_CHANGED', stage: 'prod', from: 'ALL', to: 'ANY' }] })).toBe(false)
    expect(driftRequiresRecreate({ ...base, unavailable: 'TMS_UNREADABLE' })).toBe(false)
  })

  it('is true when the source tenant or transport mode changed, or the topology was deleted', () => {
    expect(driftRequiresRecreate({ ...base, changes: [{ kind: 'SOURCE_TENANT_CHANGED', from: 'a', to: 'b' }] })).toBe(true)
    expect(driftRequiresRecreate({ ...base, changes: [{ kind: 'TRANSPORT_MODE_CHANGED', from: 'TMS', to: 'DIRECT' }] })).toBe(true)
    expect(driftRequiresRecreate({ ...base, unavailable: 'TOPOLOGY_DELETED' })).toBe(true)
  })
})
