import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import DeliveryFlowView from './DeliveryFlowView.vue'
import type { ArtifactTenantOperation, CpiTenant, DeliveryRequest } from '@/service/model'

vi.mock('@vue-flow/core', () => ({
  VueFlow: {
    name: 'VueFlow',
    props: ['nodes', 'edges'],
    template: `
      <div class="vue-flow-stub">
        <div v-for="n in nodes" :key="n.id" class="flow-node">
          {{ n.id }}:{{ n.data.label }}:{{ n.data.isSource ? 'src' : 'stage' }}:{{ n.data.tenants.map(t => t.ID + ':' + t.Name).join(',') }}
        </div>
        <div v-for="e in edges" :key="e.id" class="flow-edge">{{ e.source }}->{{ e.target }}</div>
      </div>
    `,
  },
}))
vi.mock('@/components/DeliverGroupNode.vue', () => ({ default: { name: 'DeliverGroupNode', template: '<div />' } }))
vi.mock('@ui5/webcomponents/dist/MessageStrip.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Table.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/TableHeaderRow.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/TableHeaderCell.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/TableRow.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/TableCell.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Tag.js', () => ({}))
vi.mock('@/service/api', () => ({
  ImportOps: vi.fn(),
  DeployOps: vi.fn(),
  layoutNodes: (nodes: unknown[], edges: unknown[]) => ({ nodes, edges, height: 0, width: 0 }),
}))

const tenants: CpiTenant[] = [
  { ID: 11, Name: 'dev-src' } as CpiTenant,
  { ID: 21, Name: 'prod-a' } as CpiTenant,
  { ID: 22, Name: 'prod-b' } as CpiTenant,
]

describe('DeliveryFlowView (Phase 2 execution plan & historical fallback)', () => {
  it('renders stage tree keyed by tenant IDs from resolvedTopology', () => {
    const dr: DeliveryRequest = {
      ID: 1,
      Name: 'DR-1',
      Description: '',
      JiraLink: '',
      AggregateStatus: 'AWAITING_IMPORT',
      ArtifactTenantOperations: [],
      SourceTenant: tenants[0],
      DeliveryRule: { ID: 1, Name: 'r1' } as DeliveryRequest['DeliveryRule'],
      resolvedTopology: {
        version: 1,
        origin: { topologyId: 5, topologyName: 'prod-rollout', revision: 2, generatedAt: '2026-12-12T00:00:00Z' },
        transportMode: 'TMS',
        stages: [
          { name: 'dev', role: 'SOURCE', members: [{ tenantId: 11, tenant: 'dev-src' }] },
          { name: 'prod', role: 'STAGE', upstream: 'dev', members: [{ tenantId: 21, tenant: 'prod-a' }, { tenantId: 22, tenant: 'prod-b' }] },
        ],
        report: {},
      },
      Approvers: [],
      ApprovedBy: 'bob',
      ApprovedAt: '2026-12-12T00:00:00Z',
      CreatedBy: 'alice',
      UpdatedBy: 'alice',
      CreatedAt: '2026-12-12T00:00:00Z',
      UpdatedAt: '2026-12-12T00:00:00Z',
      Conditions: [],
    }

    const wrapper = mount(DeliveryFlowView, {
      props: { deliveryRequest: dr, cpiTenants: tenants, tenantToOps: {} },
    })

    expect(wrapper.findAll('.flow-node').map(n => n.text())).toEqual([
      'n-stage-dev:dev:src:11:dev-src',
      'n-stage-prod:prod:stage:21:prod-a,22:prod-b',
    ])
    expect(wrapper.findAll('.flow-edge').map(e => e.text())).toEqual([
      'n-stage-dev->n-stage-prod',
    ])
  })

  it('renders read-only historical operation list when resolvedTopology is absent', () => {
    const op: ArtifactTenantOperation = {
      ID: 101,
      DeliveryRequestID: 2,
      ArtifactTechID: 'iflow_order',
      ArtifactName: 'OrderSync',
      ArtifactVersion: '1.2.0',
      ArtifactType: 'IntegrationDesigntimeArtifacts',
      PackageID: 'pkg',
      PackageName: 'Pkg',
      PackageVersion: '1.0',
      TenantID: 21,
      Tenant: tenants[1],
      TransportRequestNumber: 'TR-99',
      RequestState: 'READY',
      ImportState: 'COMPLETE',
      DeployState: 'COMPLETE',
      SkipDeploy: false,
      LastError: '',
      RetryCountImport: 0,
      RetryCountDeploy: 0,
      Conditions: '',
      CreatedAt: '',
      UpdatedAt: '',
    }
    const historicalDr: DeliveryRequest = {
      ID: 2,
      Name: 'Old-DR',
      Description: '',
      JiraLink: '',
      AggregateStatus: 'DEPLOYED',
      ArtifactTenantOperations: [op],
      SourceTenant: tenants[0],
      DeliveryRule: { ID: 1, Name: 'r1' } as DeliveryRequest['DeliveryRule'],
      resolvedTopology: null,
      Approvers: [],
      ApprovedBy: 'bob',
      ApprovedAt: '2026-11-01T00:00:00Z',
      CreatedBy: 'alice',
      UpdatedBy: 'alice',
      CreatedAt: '2026-11-01T00:00:00Z',
      UpdatedAt: '2026-11-01T00:00:00Z',
      Conditions: [],
    }

    const wrapper = mount(DeliveryFlowView, {
      props: { deliveryRequest: historicalDr, cpiTenants: tenants, tenantToOps: {} },
    })

    expect(wrapper.find('.vue-flow-stub').exists()).toBe(false)
    expect(wrapper.text()).toContain('Historical delivery request')
    expect(wrapper.text()).toContain('OrderSync')
    expect(wrapper.text()).toContain('TR-99')
    expect(wrapper.text()).toContain('prod-a')
  })
})
