import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import DrDriftBanner from './DrDriftBanner.vue'
import type { DrDriftReport } from '@/service/model'

vi.mock('@ui5/webcomponents/dist/Button.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/MessageStrip.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/refresh.js', () => ({}))

describe('DrDriftBanner', () => {
  it('renders nothing when drift is null, not computed, or has no differences', () => {
    expect(mount(DrDriftBanner, { props: { drift: null, frozen: false, canRefresh: true } }).html()).toBe('<!--v-if-->')

    const notComputed: DrDriftReport = { computed: false, changes: [] }
    expect(mount(DrDriftBanner, { props: { drift: notComputed, frozen: false, canRefresh: true } }).html()).toBe('<!--v-if-->')

    // Description-only edit: revision changed, no semantic changes -> hidden
    const descOnly: DrDriftReport = {
      computed: true,
      topologyId: 1,
      topologyName: 'prod-topo',
      snapRevision: 1,
      nowRevision: 2,
      changes: [],
    }
    expect(mount(DrDriftBanner, { props: { drift: descOnly, frozen: false, canRefresh: true } }).html()).toBe('<!--v-if-->')
  })

  it('shows additions, removals with exclusion causes, and refresh button for unapproved draft', async () => {
    const drift: DrDriftReport = {
      computed: true,
      topologyId: 1,
      topologyName: 'prod-topo',
      snapRevision: 3,
      nowRevision: 4,
      changes: [
        { kind: 'MEMBERS_ADDED', stage: 'prod', tenants: ['prod-18'] },
        {
          kind: 'MEMBERS_REMOVED',
          stage: 'prod',
          tenants: ['prod-05', 'prod-07'],
          excluded: [
            {
              stage: 'prod',
              tenantId: 7,
              tenant: 'prod-07',
              cause: 'UNREACHABLE',
              detail: 'missing route from ctest to TMS node N-07',
            },
          ],
        },
      ],
    }

    const wrapper = mount(DrDriftBanner, {
      props: { drift, frozen: false, canRefresh: true },
    })

    const text = wrapper.text()
    expect(text).toContain('you can refresh the resolved topology')
    expect(text).toContain('Based on revision 3 · topology is now at revision 4')
    expect(text).toContain('+prod-18: currently in stage "prod", not included in this DR')
    expect(text).toContain('−prod-05: no longer in stage "prod" (still in this DR)')
    expect(text).toContain('−prod-07 [prod]: UNREACHABLE — missing route from ctest to TMS node N-07 (still in this DR)')

    const btn = wrapper.find('ui5-button')
    expect(btn.exists()).toBe(true)
    await btn.trigger('click')
    expect(wrapper.emitted('refresh')).toHaveLength(1)
  })

  it('shows frozen wording and hides refresh button after approval', () => {
    const drift: DrDriftReport = {
      computed: true,
      snapRevision: 2,
      nowRevision: 2,
      changes: [{ kind: 'MEMBERS_ADDED', stage: 'prod', tenants: ['prod-99'] }],
    }

    const wrapper = mount(DrDriftBanner, {
      props: { drift, frozen: true, canRefresh: false },
    })

    expect(wrapper.text()).toContain('if recreated now, the delivery scope would differ')
    expect(wrapper.find('ui5-button').exists()).toBe(false)
  })

  it('renders backend change kinds with from → to', () => {
    const drift: DrDriftReport = {
      computed: true,
      snapRevision: 2,
      nowRevision: 3,
      changes: [
        { kind: 'UPSTREAM_CHANGED', stage: 'prod', from: 'ctest', to: 'preprod' },
        { kind: 'ENTRY_CHANGED', stage: 'prod', from: 'requireApproval=true', to: 'requireApproval=false' },
        { kind: 'EXIT_CHANGED', stage: 'ctest', from: 'ALL', to: 'ANY' },
        { kind: 'STAGE_ADDED', stage: 'canary', tenants: ['c1'] },
      ],
    }
    const text = mount(DrDriftBanner, { props: { drift, frozen: false, canRefresh: true } }).text()

    expect(text).toContain('Stage "prod" upstream changed: ctest → preprod')
    expect(text).toContain('Stage "prod" entry gate changed: requireApproval=true → requireApproval=false')
    expect(text).toContain('Stage "ctest" exit gate changed: ALL → ANY')
    expect(text).toContain('+Stage "canary" added (c1)')
    expect(text).not.toContain('_CHANGED')
  })

  it.each([
    { kind: 'SOURCE_TENANT_CHANGED' as const, from: 'dev', to: 'dev-2', line: 'Source tenant changed: dev → dev-2' },
    { kind: 'TRANSPORT_MODE_CHANGED' as const, from: 'TMS', to: 'DIRECT', line: 'Transport mode changed: TMS → DIRECT' },
  ])('asks to recreate instead of refresh on $kind', ({ kind, from, to, line }) => {
    const drift: DrDriftReport = { computed: true, snapRevision: 2, nowRevision: 3, changes: [{ kind, from, to }] }
    const wrapper = mount(DrDriftBanner, { props: { drift, frozen: false, canRefresh: true } })

    expect(wrapper.text()).toContain(line)
    expect(wrapper.text()).toContain('recreate the delivery request')
    expect(wrapper.text()).not.toContain('you can refresh')
    expect(wrapper.find('ui5-button').exists()).toBe(false)
  })

  it('asks to recreate a draft whose bound topology was deleted', () => {
    const deleted: DrDriftReport = { computed: true, topologyName: 'topo-b', changes: [], unavailable: 'TOPOLOGY_DELETED' }
    const wrapper = mount(DrDriftBanner, { props: { drift: deleted, frozen: false, canRefresh: true } })

    expect(wrapper.text()).toContain('recreate the delivery request')
    expect(wrapper.find('ui5-button').exists()).toBe(false)
  })

  it('renders TOPOLOGY_DELETED, TMS_UNREADABLE, and ruleTopologyNote', () => {
    const deleted: DrDriftReport = {
      computed: true,
      topologyName: 'topo-b',
      changes: [],
      unavailable: 'TOPOLOGY_DELETED',
      ruleTopologyNote: 'Delivery rule "r1" currently references topology "topo-c"; this delivery request remains bound to topology "topo-b".',
    }
    const w1 = mount(DrDriftBanner, { props: { drift: deleted, frozen: true, canRefresh: false } })
    expect(w1.text()).toContain('Bound topology "topo-b" has been deleted')
    expect(w1.text()).toContain('currently references topology "topo-c"')

    const unreadable: DrDriftReport = {
      computed: true,
      changes: [],
      unavailable: 'TMS_UNREADABLE',
    }
    const w2 = mount(DrDriftBanner, { props: { drift: unreadable, frozen: false, canRefresh: true } })
    expect(w2.text()).toContain('Central TMS is currently unreadable')
  })
})
