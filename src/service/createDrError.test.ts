import { describe, expect, it } from 'vitest'
import { parseCreateDrError } from './createDrError'
import type { HttpError } from './http'

const httpError = (data: unknown): HttpError => ({ message: 'request failed', code: 'BAD_REQUEST', status: 400, retryable: false, data } as HttpError)

describe('parseCreateDrError', () => {
  it('returns nothing without an error', () => {
    expect(parseCreateDrError(null)).toEqual({ hint: '', issues: [], skipErrors: [] })
  })

  it('lists topology issues when the bound topology blocks DR creation', () => {
    const info = parseCreateDrError(httpError({
      code: 'TOPOLOGY_RESOLUTION_BLOCKED',
      errors: [
        { code: 'STAGE_EMPTY', stage: 'prod', message: 'stage "prod" has no remaining members' },
        { code: 'TMS_UNREADABLE', message: 'cannot verify TMS reachability' },
      ],
    }))

    expect(info.issues).toEqual([
      'STAGE_EMPTY [prod]: stage "prod" has no remaining members',
      'TMS_UNREADABLE: cannot verify TMS reachability',
    ])
    expect(info.skipErrors).toEqual([])
    expect(info.hint).toContain('cannot be resolved')
  })

  it('lists skipped artifacts from the validation summary', () => {
    const skipped = [{ artifactID: 'iflow-a', packageID: 'pkg', reason: 'source tenant has no data for this artifact' }]
    const info = parseCreateDrError(httpError({
      code: 'INVALID_INPUT',
      errors: { requested: 1, created: 0, errors: skipped },
    }))

    expect(info.skipErrors).toEqual(skipped)
    expect(info.issues).toEqual([])
  })

  it.each([
    ['SNAPSHOT_EXPIRED', 'Re-run the version compare'],
    ['SNAPSHOT_STALE', 'preview again'],
    ['RULE_NO_TOPOLOGY', 'Bind the delivery rule to a topology'],
  ])('explains %s', (code, text) => {
    expect(parseCreateDrError(httpError({ code })).hint).toContain(text)
  })
})
