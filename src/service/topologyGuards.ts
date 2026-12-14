import type { LabelPlanResult, ResolvedStage, ResolvedTopology, TopologyChange, TopologyExclusion, TopologyIssue, TopologyPreview } from './model'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const isString = (value: unknown): value is string => typeof value === 'string'
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const optional = (value: unknown, check: (value: unknown) => boolean) => value === undefined || check(value)
const arrayOf = <T>(value: unknown, check: (value: unknown) => value is T): value is T[] => Array.isArray(value) && value.every(check)

function isIssue(value: unknown): value is TopologyIssue {
  return isRecord(value) && isString(value.code) && isString(value.message) &&
    optional(value.path, isString) && optional(value.stage, isString) && optional(value.tenants, v => arrayOf(v, isString))
}

function isChange(value: unknown): value is TopologyChange {
  return isRecord(value) && isString(value.kind) && optional(value.stage, isString) &&
    optional(value.from, isString) && optional(value.to, isString) && optional(value.tenants, v => arrayOf(v, isString))
}

function isExclusion(value: unknown): value is TopologyExclusion {
  return isRecord(value) && isString(value.stage) && isString(value.tenant) &&
    isString(value.cause) && ['SPEC_EXCLUDE', 'NOT_READY', 'UNREACHABLE', 'NOT_FOUND'].includes(value.cause) &&
    optional(value.tenantId, isNumber) && optional(value.detail, isString)
}

function isStage(value: unknown): value is ResolvedStage {
  return isRecord(value) && isString(value.name) && (value.role === 'SOURCE' || value.role === 'STAGE') &&
    optional(value.upstream, isString) &&
    (value.entry === undefined || (isRecord(value.entry) && typeof value.entry.requireApproval === 'boolean')) &&
    (value.exit === undefined || (isRecord(value.exit) && isString(value.exit.threshold) && ['ALL', 'ANY', 'AT_LEAST_N'].includes(value.exit.threshold) && optional(value.exit.n, isNumber))) &&
    arrayOf(value.members, (member): member is ResolvedStage['members'][number] => isRecord(member) && isNumber(member.tenantId) && isString(member.tenant))
}

function isResolvedTopology(value: unknown): value is ResolvedTopology {
  return isRecord(value) && isNumber(value.version) && (value.transportMode === 'TMS' || value.transportMode === 'DIRECT') &&
    isRecord(value.origin) && isNumber(value.origin.topologyId) && isString(value.origin.topologyName) &&
    isNumber(value.origin.revision) && isString(value.origin.generatedAt) && arrayOf(value.stages, isStage) &&
    isRecord(value.report) && optional(value.report.excluded, v => arrayOf(v, isExclusion)) && optional(value.report.warnings, v => arrayOf(v, isIssue))
}

export function isTopologyPreview(value: unknown): value is TopologyPreview {
  return isRecord(value) && isString(value.name) && typeof value.changed === 'boolean' &&
    optional(value.topologyId, isNumber) && optional(value.revision, isNumber) &&
    optional(value.referencedRuleCount, isNumber) &&
    arrayOf(value.violations, isIssue) && arrayOf(value.warnings, isIssue) && arrayOf(value.rejections, isIssue) &&
    arrayOf(value.changes, isChange) && (value.resolvedTopology === null || isResolvedTopology(value.resolvedTopology))
}

export function isLabelPlanResult(value: unknown): value is LabelPlanResult {
  return isRecord(value) && isRecord(value.labels) && Object.values(value.labels).every(isString) &&
    typeof value.requiresConfirm === 'boolean' && arrayOf(value.violations, isIssue) && arrayOf(value.warnings, isIssue) &&
    arrayOf(value.changes, (change): change is LabelPlanResult['changes'][number] => isRecord(change) &&
      isString(change.kind) && ['JOIN', 'LEAVE', 'MOVE'].includes(change.kind) && isNumber(change.topologyId) && isString(change.topology) &&
      optional(change.fromStage, isString) && optional(change.toStage, isString)) &&
    arrayOf(value.executionChanges, (change): change is LabelPlanResult['executionChanges'][number] => isRecord(change) &&
      (change.kind === 'MEMBERS_ADDED' || change.kind === 'MEMBERS_REMOVED') && isNumber(change.topologyId) &&
      isString(change.topology) && isString(change.stage) && arrayOf(change.tenants, isString) && optional(change.excluded, v => arrayOf(v, isExclusion)))
}

export function requestError(value: unknown, fallback = 'The request could not be completed.') {
  const error = isRecord(value) ? value : {}
  const data = isRecord(error.data) ? error.data : {}
  return {
    message: isString(error.message) ? error.message : isString(value) ? value : fallback,
    status: isNumber(error.status) ? error.status : undefined,
    code: isString(data.code) ? data.code : undefined,
    details: data.errors,
  }
}

// Formats backend Issue details (TOPOLOGY_RESOLUTION_BLOCKED, APPROVAL_VERIFICATION_FAILED, …)
// as one "CODE [stage]: message" line each.
export function issueMessages(details: unknown[]): string[] {
  return details.map(item => {
    if (isRecord(item) && isString(item.message)) {
      const stage = isString(item.stage) && item.stage ? ` [${item.stage}]` : ''
      const code = isString(item.code) && item.code ? item.code : ''
      return `${code}${stage}${code || stage ? ': ' : ''}${item.message}`
    }
    return String(item)
  })
}

export function readStringValue(target: unknown): string | undefined {
  return isRecord(target) && isString(target.value) ? target.value : undefined
}
