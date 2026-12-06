import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import TenantLabelsCard from './TenantLabelsCard.vue'
import { ApplyTenantLabels, GetLabelUsage, GetTenantTopologies, PlanTenantLabels } from '@/service/api'
import type { LabelPlanResult } from '@/service/model'

// Test the Vue projection and controls, not UI5's own rendering.
vi.mock('@ui5/webcomponents/dist/Input.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/SuggestionItem.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Button.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/CheckBox.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/MessageStrip.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Tag.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Text.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/decline.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/add.js', () => ({}))
vi.mock('@/service/api', () => ({
  ApplyTenantLabels: vi.fn(),
  GetLabelUsage: vi.fn(),
  GetTenantTopologies: vi.fn(),
  PlanTenantLabels: vi.fn(),
}))

function result(overrides: Partial<LabelPlanResult> = {}): LabelPlanResult {
  return {
    labels: { tier: 'test' },
    changes: [],
    executionChanges: [{
      topologyId: 7, topology: 'rollout', stage: 'prod', kind: 'MEMBERS_REMOVED', tenants: ['prod-a'],
      excluded: [{ stage: 'prod', tenant: 'prod-a', cause: 'UNREACHABLE', detail: 'missing route from preprod-y' }],
    }],
    violations: [], warnings: [], requiresConfirm: false,
    ...overrides,
  }
}

describe('TenantLabelsCard execution changes', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(GetLabelUsage).mockResolvedValue([])
    vi.mocked(GetTenantTopologies).mockResolvedValue([])
    Object.defineProperty(window, '$toast', { configurable: true, value: { success: vi.fn() } })
  })

  async function preview(plan: LabelPlanResult) {
    vi.mocked(PlanTenantLabels).mockResolvedValue(plan)
    const wrapper = mount(TenantLabelsCard, { props: { tenantId: 2, labels: { tier: 'test' }, canEdit: true } })
    await flushPromises()
    await wrapper.findAll('ui5-button').find(b => b.text() === 'Preview')!.trigger('click')
    await flushPromises()
    return wrapper
  }

  it('shows downstream removals and reasons without requiring confirmation', async () => {
    const plan = result()
    const wrapper = await preview(plan)
    expect(wrapper.text()).toContain('rollout / prod: prod-a')
    expect(wrapper.text()).toContain('UNREACHABLE: missing route from preprod-y')
    expect(wrapper.text()).not.toContain('No topology membership changes.')
    expect(wrapper.find('ui5-checkbox').exists()).toBe(false)
    const apply = wrapper.findAll('ui5-button').find(b => b.text() === 'Apply')!
    expect(apply.attributes('disabled')).toBe('false')
    vi.mocked(ApplyTenantLabels).mockResolvedValue(plan)
    await apply.trigger('click')
    await flushPromises()
    expect(ApplyTenantLabels).toHaveBeenCalledWith(2, { tier: 'test' }, false)
    expect(wrapper.emitted('updated')).toEqual([[{ tier: 'test' }]])
    wrapper.unmount()
  })

  it('shows added members without stale removal reasons', async () => {
    const wrapper = await preview(result({ executionChanges: [{
      topologyId: 7, topology: 'rollout', stage: 'prod', kind: 'MEMBERS_ADDED', tenants: ['prod-a'],
    }] }))
    expect(wrapper.text()).toContain('ADD')
    expect(wrapper.text()).toContain('rollout / prod: prod-a')
    expect(wrapper.text()).not.toContain('UNREACHABLE')
    wrapper.unmount()
  })

  it('keeps own MOVE confirmation independent of downstream changes', async () => {
    const wrapper = await preview(result({
      changes: [{ kind: 'MOVE', topologyId: 7, topology: 'rollout', fromStage: 'test', toStage: 'prod' }],
      requiresConfirm: true,
    }))
    expect(wrapper.find('ui5-checkbox').exists()).toBe(true)
    const apply = wrapper.findAll('ui5-button').find(b => b.text() === 'Apply')!
    expect(apply.attributes('disabled')).toBe('true')
    expect(ApplyTenantLabels).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('shows no changes only when both kinds of membership changes are empty', async () => {
    const wrapper = await preview(result({ executionChanges: [] }))
    expect(wrapper.text()).toContain('No topology membership changes.')
    expect(wrapper.text()).not.toContain('Execution member changes for future DRs')
    wrapper.unmount()
  })
})
