import type { HttpError } from './http'
import type { MismatchSkipError } from './model'
import { isRecord, issueMessages } from './topologyGuards'

export interface CreateDrErrorInfo {
  hint: string
  issues: string[]
  skipErrors: MismatchSkipError[]
}

const hints: Record<string, string> = {
  SNAPSHOT_EXPIRED: 'The source tenant of the bound topology changed after this snapshot was taken. Re-run the version compare and create the delivery request from the new snapshot.',
  SNAPSHOT_STALE: 'The snapshot was refreshed after this preview. Close the dialog and preview again.',
  RULE_NO_TOPOLOGY: 'Bind the delivery rule to a topology before creating a delivery request.',
  TOPOLOGY_RESOLUTION_BLOCKED: 'The bound topology cannot be resolved for a new delivery request. Fix the issues below in the topology or tenants, then try again.',
}

// A failed "create DR from mismatch" carries two different `errors` shapes: an
// Issue list when the bound topology blocks DR creation, and a summary whose
// `errors` are the skipped artifacts when no artifact passes validation.
export function parseCreateDrError(error: HttpError | null | undefined): CreateDrErrorInfo {
  const code = error?.data?.code
  const details = error?.data?.errors
  return {
    hint: typeof code === 'string' ? hints[code] ?? '' : '',
    issues: Array.isArray(details) ? issueMessages(details) : [],
    skipErrors: isRecord(details) && Array.isArray(details.errors) ? (details.errors as MismatchSkipError[]) : [],
  }
}
