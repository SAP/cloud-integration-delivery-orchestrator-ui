import type { LabelPlanResult, TenantTopologyMembership, TopologyPreview } from './model'

export interface TmsRequirement {
  required: boolean
  topologies: string[]
}

// Derives whether TMS extension is required for a tenant from its matched
// topology memberships (RFC 032 02 §2.1, P2 Decision 10): matched by any TMS
// topology (regardless of readiness status) => required.
export function deriveTmsRequirement(memberships: TenantTopologyMembership[]): TmsRequirement {
  const names = new Set<string>()
  for (const m of memberships) {
    if (m.transportMode === 'TMS') {
      names.add(m.topology)
    }
  }
  const topologies = Array.from(names).sort((a, b) => a.localeCompare(b))
  return { required: topologies.length > 0, topologies }
}

function count(value: number, name: string) {
  return `${value} ${name}${value === 1 ? '' : 's'}`
}

export function labelPreviewStatus(result: LabelPlanResult) {
  const members = result.executionChanges.reduce((total, change) => total + change.tenants.length, 0)
  return `Label preview complete. ${count(result.changes.length, 'topology membership change')}. ` +
    `${members} execution member additions or removals. ${count(result.violations.length, 'error')}. ${count(result.warnings.length, 'warning')}.` +
    (result.requiresConfirm ? ' Stage movement requires confirmation.' : '')
}

export function topologyPreviewStatus(result: TopologyPreview, update: boolean) {
  const changes = update ? `${count(result.changes.length, 'topology change')}. ` : result.resolvedTopology
    ? `${count(result.resolvedTopology.stages.length, 'stage')}. ${count(result.resolvedTopology.stages.reduce((total, stage) => total + stage.members.length, 0), 'resolved member')}. `
    : ''
  const warnings = result.warnings.length + (result.resolvedTopology?.report.warnings?.length ?? 0)
  return `Topology preview complete. ${changes}${count(result.violations.length, 'error')}. ` +
    `${count(result.rejections.length, 'DR creation rejection')}. ${count(warnings, 'warning')}.`
}
