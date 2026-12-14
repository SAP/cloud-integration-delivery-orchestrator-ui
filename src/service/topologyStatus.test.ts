import { describe, expect, it } from 'vitest'
import { deriveTmsRequirement, labelPreviewStatus, topologyPreviewStatus } from './topologyStatus'
import { topologyPreview } from '@/test/topologyFixtures'
import type { LabelPlanResult } from './model'

describe('operation feedback summaries', () => {
  it('summarizes label changes and confirmation without reading every diagnostic', () => {
    const result: LabelPlanResult = {
      labels: {}, changes: [{ kind: 'MOVE', topologyId: 1, topology: 'rollout', fromStage: 'test', toStage: 'prod' }],
      executionChanges: [{ topologyId: 1, topology: 'rollout', stage: 'prod', kind: 'MEMBERS_ADDED', tenants: ['a', 'b'] }],
      violations: [{ code: 'I4', message: 'detailed error' }], warnings: [{ code: 'NEW_VALUE', message: 'detailed warning' }], requiresConfirm: true,
    }
    const text = labelPreviewStatus(result)
    expect(text).toContain('1 topology membership change')
    expect(text).toContain('2 execution member additions or removals')
    expect(text).toContain('1 error')
    expect(text).toContain('1 warning')
    expect(text).toContain('requires confirmation')
    expect(text).not.toContain('detailed')
  })

  it('keeps topology admission errors, DR rejections and warnings distinct', () => {
    const result = topologyPreview({
      violations: [{ code: 'I4', message: 'detailed error' }],
      rejections: [{ code: 'STAGE_EMPTY', message: 'detailed rejection' }],
      warnings: [{ code: 'UNKNOWN_FIELD', message: 'detailed warning' }],
      resolvedTopology: { version: 1, origin: { topologyId: 1, topologyName: 'rollout', revision: 1, generatedAt: 'now' }, transportMode: 'DIRECT',
        stages: [{ name: 'src', role: 'SOURCE', members: [{ tenantId: 1, tenant: 'src' }] }], report: { warnings: [{ code: 'W1', message: 'route detail' }] } },
    })
    const text = topologyPreviewStatus(result, false)
    expect(text).toContain('1 stage')
    expect(text).toContain('1 resolved member')
    expect(text).toContain('1 error')
    expect(text).toContain('1 DR creation rejection')
    expect(text).toContain('2 warnings')
    expect(text).not.toContain('detailed')
  })

  it('counts topology changes for an update preview', () => {
    expect(topologyPreviewStatus(topologyPreview({ changes: [{ kind: 'STAGE_ADDED' }, { kind: 'STAGE_REMOVED' }] }), true)).toContain('2 topology changes')
  })

  it('derives TMS extension requirement from matched TMS topologies regardless of readiness', () => {
    expect(deriveTmsRequirement([])).toEqual({ required: false, topologies: [] })
    expect(deriveTmsRequirement([
      { topologyId: 1, topology: 'direct-only', transportMode: 'DIRECT', stage: 'prod', status: 'MEMBER' },
    ])).toEqual({ required: false, topologies: [] })

    expect(deriveTmsRequirement([
      { topologyId: 1, topology: 'direct-only', transportMode: 'DIRECT', stage: 'prod', status: 'MEMBER' },
      { topologyId: 2, topology: 'tms-b', transportMode: 'TMS', stage: 'prod', status: 'NOT_READY', detail: 'not started' },
      { topologyId: 3, topology: 'tms-a', transportMode: 'TMS', stage: 'ctest', status: 'UNREACHABLE', detail: 'missing route' },
      { topologyId: 2, topology: 'tms-b', transportMode: 'TMS', stage: 'prod', status: 'NOT_READY' },
    ])).toEqual({ required: true, topologies: ['tms-a', 'tms-b'] })
  })
})
