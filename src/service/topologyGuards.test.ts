import { describe, expect, it } from 'vitest'
import { isLabelPlanResult, isTopologyPreview, readStringValue, requestError } from './topologyGuards'
import { topologyPreview } from '@/test/topologyFixtures'

describe('topology response guards', () => {
  it('accepts a valid preview and rejects malformed issue and plan fields', () => {
    expect(isTopologyPreview(topologyPreview())).toBe(true)
    expect(isTopologyPreview({ ...topologyPreview(), violations: [{ code: 'INVALID', message: 3 }] })).toBe(false)
    expect(isTopologyPreview({ ...topologyPreview(), resolvedTopology: { stages: [] } })).toBe(false)
    expect(isTopologyPreview([])).toBe(false)
  })

  it('rejects malformed label changes before the component reads them', () => {
    const plan = { labels: { tier: 'test' }, changes: [], executionChanges: [], violations: [], warnings: [], requiresConfirm: false }
    expect(isLabelPlanResult(plan)).toBe(true)
    expect(isLabelPlanResult({ ...plan, labels: { tier: 3 } })).toBe(false)
    expect(isLabelPlanResult({ ...plan, executionChanges: [{ tenants: 'not an array' }] })).toBe(false)
    expect(isLabelPlanResult({ ...plan, changes: [{ kind: { toString: () => 'JOIN' } }] })).toBe(false)
  })

  it('handles unknown errors and preserves structured details without a cast', () => {
    expect(requestError(null).message).toContain('could not be completed')
    expect(requestError('failed').message).toBe('failed')
    expect(requestError(new Error('failed')).message).toBe('failed')
    expect(requestError({ message: 'conflict', status: 409, data: { code: 'LABELS_CHANGED', errors: {} } })).toEqual({ message: 'conflict', status: 409, code: 'LABELS_CHANGED', details: {} })
  })

  it('reads only string-valued input targets', () => {
    expect(readStringValue({ value: 'prod' })).toBe('prod')
    expect(readStringValue({ value: 3 })).toBeUndefined()
    expect(readStringValue(null)).toBeUndefined()
  })
})
