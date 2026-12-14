import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import TopologyTmsView from './TopologyTmsView.vue'
import type { TmsView } from '@/service/model'

vi.mock('@vue-flow/core', () => ({
  VueFlow: {
    name: 'VueFlow',
    props: ['nodes', 'edges'],
    template: '<div class="mock-flow" :data-nodes="nodes.length" :data-edges="edges.length" />',
  },
}))
vi.mock('@ui5/webcomponents/dist/MessageStrip.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Tag.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Text.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/BusyIndicator.js', () => ({}))

describe('TopologyTmsView', () => {
  it('renders classified routes, missing R2 edges, and W1-W3 warnings', () => {
    const view: TmsView = {
      available: true,
      nodes: [
        { nodeId: 10, nodeName: 'N-SRC', tenants: ['src'], stage: 'src', inTopology: true, ready: true },
        { nodeId: 20, nodeName: 'N-P1', tenants: ['p1'], stage: 'prod', inTopology: true, ready: true },
        { nodeId: 21, nodeName: 'N-P2', tenants: ['p2'], stage: 'prod', inTopology: true, ready: false },
      ],
      routes: [
        { sourceNodeId: 10, sourceNodeName: 'N-SRC', targetNodeId: 20, targetNodeName: 'N-P1', kind: 'SUPPORT', fromStage: 'src', toStage: 'prod' },
      ],
      missingRoutes: [
        {
          fromStage: 'src',
          toStage: 'prod',
          targetTenant: 'p2',
          targetNodeId: 21,
          targetNodeName: 'N-P2',
          upstreamTenants: ['src'],
          upstreamNodeIds: [10],
          detail: 'missing route from src to TMS node N-P2',
        },
      ],
      warnings: [
        { code: 'TMS_ROUTE_EXTERNAL', stage: 'prod', tenants: ['p1'], message: 'routes lead outside topology' },
      ],
    }

    const wrapper = mount(TopologyTmsView, { props: { view } })
    const flow = wrapper.find('.mock-flow')
    expect(flow.attributes('data-nodes')).toBe('3')
    // 1 real SUPPORT route + 1 dashed R2 missing route edge = 2 edges
    expect(flow.attributes('data-edges')).toBe('2')
    expect(wrapper.text()).toContain('[R2 missing] src → prod · p2 (N-P2)')
    expect(wrapper.text()).toContain('[TMS_ROUTE_EXTERNAL] prod: routes lead outside topology')
  })

  it('renders unavailable strip when cTMS cannot be read', () => {
    const view: TmsView = {
      available: false,
      unavailableReason: 'CENTRAL_TMS_NOT_CONFIGURED',
      nodes: [],
      routes: [],
      missingRoutes: [],
      warnings: [],
    }
    const wrapper = mount(TopologyTmsView, { props: { view } })
    expect(wrapper.text()).toContain('Central TMS view is unavailable (CENTRAL_TMS_NOT_CONFIGURED)')
  })
})
