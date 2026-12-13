import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import DeliveryRuleView from './DeliveryRuleView.vue'
import { DeleteDeliveryRule, GetDeliveryRules, GetTopologies, GetTopology, UpsertDeliveryRule } from '@/service/api'
import { deferred, topologyDetail } from '@/test/topologyFixtures'
import type { DeliveryRule, TopologyDetail } from '@/service/model'

vi.mock('@ui5/webcomponents/dist/Dialog.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Toolbar.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/ToolbarButton.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Button.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/BusyIndicator.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Input.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/MessageStrip.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Select.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Option.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Switch.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Tag.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Text.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/SegmentedButton.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/SegmentedButtonItem.js', () => ({}))

vi.mock('@/components/DataTable.vue', () => ({
  default: {
    name: 'DataTable',
    props: ['data', 'columns', 'handleAdd', 'customToolBars'],
    template: `
      <div>
        <div v-for="row in data" :key="row.ID" class="rule-row">{{ row.Name }}:{{ row.TopologyID ?? 'unbound' }}</div>
        <button v-if="handleAdd" class="add-btn" @click="handleAdd()">Add</button>
        <button v-for="bar in customToolBars ?? []" :key="bar.text" :class="'bar-' + bar.text" @click="bar.func(data.slice(0, 1))">{{ bar.text }}</button>
      </div>
    `,
  },
}))

vi.mock('@/components/ResolvedTopologyPanel.vue', () => ({
  default: {
    name: 'ResolvedTopologyPanel',
    props: ['resolvedTopology', 'violations', 'rejections'],
    template: '<div class="plan-summary">{{ resolvedTopology?.origin?.topologyName ?? "none" }}</div>',
  },
}))

vi.mock('@/composables/useAuth', () => ({ useAuth: () => ({ hasScope: () => true }) }))
vi.mock('@/service/api', () => ({
  GetDeliveryRules: vi.fn(),
  UpsertDeliveryRule: vi.fn(),
  DeleteDeliveryRule: vi.fn(),
  GetTopologies: vi.fn(),
  GetTopology: vi.fn(),
}))

function makeRule(overrides: Partial<DeliveryRule> = {}): DeliveryRule {
  return {
    ID: 1,
    CreatedAt: '2026-12-09T00:00:00Z',
    UpdatedAt: '2026-12-09T00:00:00Z',
    Name: 'rule-bound',
    VersionPattern: '1.*.*',
    TopologyID: 10,
    Topology: { ID: 10, Name: 'topology-10' },
    SkipApprove: false,
    RequireJira: false,
    Active: true,
    CreatedBy: 'alice',
    UpdatedBy: 'alice',
    ...overrides,
  }
}

function withResolved(detail: TopologyDetail): TopologyDetail {
  return {
    ...detail,
    resolvedTopology: {
      version: 1,
      origin: { topologyId: detail.id, topologyName: detail.name, revision: detail.currentRevision, generatedAt: '2026-12-09T00:00:00Z' },
      transportMode: detail.document.transportMode,
      stages: [{ name: 'src', role: 'SOURCE', members: [{ tenantId: 1, tenant: 't-src' }] }],
      report: {},
    },
  }
}

describe('DeliveryRuleView (Phase 1 topology binding)', () => {
  const push = vi.fn()

  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(GetDeliveryRules).mockResolvedValue([
      makeRule({ ID: 1, Name: 'alpha-bound', TopologyID: 10, Topology: { ID: 10, Name: 'topology-10' } }),
      makeRule({ ID: 2, Name: 'beta-unbound', TopologyID: null, Topology: null }),
    ])
    vi.mocked(GetTopologies).mockResolvedValue([topologyDetail(10, 2), topologyDetail(20, 1)])
    vi.mocked(GetTopology).mockImplementation(id => Promise.resolve(withResolved(topologyDetail(id, 2))))
    vi.mocked(UpsertDeliveryRule).mockResolvedValue(makeRule())
    vi.mocked(DeleteDeliveryRule).mockResolvedValue({} as Awaited<ReturnType<typeof DeleteDeliveryRule>>)
    Object.defineProperty(window, '$toast', { configurable: true, value: { warning: vi.fn(), success: vi.fn(), error: vi.fn() } })
  })

  async function mountView() {
    const wrapper = mount(DeliveryRuleView, {
      global: { mocks: { $router: { push } } },
    })
    await flushPromises()
    return wrapper
  }

  it('filters unbound rules and shows counts', async () => {
    const wrapper = await mountView()
    expect(wrapper.findAll('.rule-row').map(r => r.text())).toEqual([
      'alpha-bound:10',
      'beta-unbound:unbound',
    ])

    const unboundFilter = wrapper.findAll('ui5-segmented-button-item').find(i => i.text().includes('Unbound'))
    expect(unboundFilter?.text()).toContain('Unbound (1)')
    await unboundFilter!.trigger('click')
    expect(wrapper.findAll('.rule-row').map(r => r.text())).toEqual(['beta-unbound:unbound'])
  })

  it('requires selecting a topology before saving and sends TopologyID without legacy tenant fields', async () => {
    const wrapper = await mountView()
    await wrapper.find('.add-btn').trigger('click')
    await flushPromises()

    const inputs = wrapper.findAll('ui5-input')
    Object.defineProperty(inputs[0].element, 'value', { configurable: true, writable: true, value: 'release-2608' })
    inputs[0].element.dispatchEvent(new Event('input'))
    Object.defineProperty(inputs[1].element, 'value', { configurable: true, writable: true, value: '2608.*.*' })
    inputs[1].element.dispatchEvent(new Event('input'))

    const saveBtn = wrapper.findAll('ui5-toolbar-button').find(b => b.attributes('text') === 'Save')
    await saveBtn!.trigger('click')
    await flushPromises()

    expect(UpsertDeliveryRule).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Please select a delivery topology.')

    const select = wrapper.find('ui5-select')
    select.element.dispatchEvent(new CustomEvent('change', { detail: { selectedOption: { value: '20' } } }))
    await flushPromises()

    expect(GetTopology).toHaveBeenCalledWith(20)
    expect(wrapper.find('.plan-summary').text()).toBe('topology-20')

    await saveBtn!.trigger('click')
    await flushPromises()

    expect(UpsertDeliveryRule).toHaveBeenCalledWith({
      ID: undefined,
      Name: 'release-2608',
      VersionPattern: '2608.*.*',
      TopologyID: 20,
      Active: true,
      SkipApprove: false,
      RequireJira: false,
    })
  })

  it('ignores stale topology plan responses when selection changes rapidly', async () => {
    const first = deferred<TopologyDetail>()
    const second = deferred<TopologyDetail>()
    vi.mocked(GetTopology).mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise)

    const wrapper = await mountView()
    await wrapper.find('.add-btn').trigger('click')
    await flushPromises()

    const select = wrapper.find('ui5-select')
    select.element.dispatchEvent(new CustomEvent('change', { detail: { selectedOption: { value: '10' } } }))
    select.element.dispatchEvent(new CustomEvent('change', { detail: { selectedOption: { value: '20' } } }))

    second.resolve(withResolved(topologyDetail(20, 1)))
    await flushPromises()
    expect(wrapper.find('.plan-summary').text()).toBe('topology-20')

    first.resolve(withResolved(topologyDetail(10, 2)))
    await flushPromises()
    expect(wrapper.find('.plan-summary').text()).toBe('topology-20')
  })

  it('navigates to topology page for selected or new topology', async () => {
    const wrapper = await mountView()
    await wrapper.find('.bar-Edit').trigger('click')
    await flushPromises()

    const openBtn = wrapper.findAll('ui5-button').find(b => b.text().trim() === 'Open Topology')
    await openBtn!.trigger('click')
    expect(push).toHaveBeenCalledWith({ path: '/config/delivery-topology', query: { topologyId: '10' } })

    await wrapper.find('.add-btn').trigger('click')
    await flushPromises()
    const newBtn = wrapper.findAll('ui5-button').find(b => b.text().trim() === 'New Topology')
    await newBtn!.trigger('click')
    expect(push).toHaveBeenCalledWith({ path: '/config/delivery-topology', query: { create: '1' } })
  })
})
