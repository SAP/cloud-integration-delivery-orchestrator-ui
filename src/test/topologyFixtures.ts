import type { TopologyDetail, TopologyPreview } from '@/service/model'

export function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  let reject: (reason: unknown) => void = () => {}
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

export function topologyPreview(overrides: Partial<TopologyPreview> = {}): TopologyPreview {
  return { name: 'rollout', changed: true, revision: 1, referencedRuleCount: 0, resolvedTopology: null, violations: [], warnings: [], rejections: [], changes: [], ...overrides }
}

export function topologyDetail(id: number, revision = 3): TopologyDetail {
  return {
    id, name: `topology-${id}`, currentRevision: revision,
    referencedByRules: [], updatedBy: 'tester', updatedAt: '2026-12-08T00:00:00Z', resolvedTopology: null, violations: [], rejections: [],
    document: { schemaVersion: 1, kind: 'DeliveryTopology', name: `topology-${id}`, transportMode: 'DIRECT', stages: [] },
  }
}
