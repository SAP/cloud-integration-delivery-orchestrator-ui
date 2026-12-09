import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import TenantLabelsCard from './TenantLabelsCard.vue'
import { ApplyTenantLabels, GetLabelUsage, GetTenantTopologies, PlanTenantLabels } from '@/service/api'
import type { LabelPlanResult, TenantTopologyMembership } from '@/service/model'
import { deferred } from '@/test/topologyFixtures'
import { readStringValue } from '@/service/topologyGuards'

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

describe('TenantLabelsCard request and editor correctness', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(GetLabelUsage).mockResolvedValue([])
    vi.mocked(GetTenantTopologies).mockResolvedValue([])
    vi.mocked(PlanTenantLabels).mockResolvedValue(result({ executionChanges: [] }))
    Object.defineProperty(window, '$toast', { configurable: true, value: { success: vi.fn() } })
  })

  async function card(labels: Record<string, string> = { tier: 'test' }) {
    const wrapper = mount(TenantLabelsCard, { props: { tenantId: 2, labels, canEdit: true } })
    await flushPromises()
    return wrapper
  }

  function button(wrapper: VueWrapper, text: string) {
    const found = wrapper.findAll('ui5-button').find(b => b.text() === text)
    if (!found) throw new Error(`Missing button: ${text}`)
    return found
  }

  async function input(wrapper: VueWrapper, index: number, value: string, event: 'input' | 'change' = 'input') {
    const element = wrapper.findAll('ui5-input')[index]
    Object.defineProperty(element.element, 'value', { configurable: true, writable: true, value })
    await element.trigger(event)
  }

  it('filters key suggestions by case-insensitive containment without stripping prefixes', async () => {
    vi.mocked(GetLabelUsage).mockResolvedValue([
      { key: 'delivery.example.com/Tier', values: [{ value: 'Prod', count: 2 }] },
      { key: 'region', values: [{ value: 'eu', count: 1 }] },
    ])
    const wrapper = await card({})
    await button(wrapper, 'Add label').trigger('click')
    await input(wrapper, 0, 'TIER')
    expect(wrapper.findAll('ui5-input')[0].findAll('ui5-suggestion-item').map(item => item.attributes('text'))).toEqual(['delivery.example.com/Tier'])
    expect(readStringValue(wrapper.findAll('ui5-input')[0].element)).toBe('TIER')
    await input(wrapper, 0, '')
    expect(wrapper.findAll('ui5-input')[0].findAll('ui5-suggestion-item')).toHaveLength(2)
    expect(GetLabelUsage).toHaveBeenCalledTimes(1)
    expect(PlanTenantLabels).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('filters values for the exact key and preserves the selected value case', async () => {
    const key = 'delivery.example.com/Tier'
    vi.mocked(GetLabelUsage).mockResolvedValue([{ key, values: [{ value: 'Prod', count: 2 }, { value: 'test', count: 1 }] }])
    vi.mocked(PlanTenantLabels).mockResolvedValue(result({ labels: { [key]: 'Prod' }, executionChanges: [] }))
    const wrapper = await card({ [key]: 'old' })
    await input(wrapper, 1, 'PR')
    expect(wrapper.findAll('ui5-input')[1].findAll('ui5-suggestion-item').map(item => item.attributes('text'))).toEqual(['Prod'])
    expect(readStringValue(wrapper.findAll('ui5-input')[1].element)).toBe('PR')
    await input(wrapper, 1, 'Prod', 'change')
    expect(wrapper.find('.new-value-hint').exists()).toBe(false)
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    expect(PlanTenantLabels).toHaveBeenCalledWith(2, { [key]: 'Prod' })
    wrapper.unmount()
  })

  it('hints only edited values and does not repeat unchanged unique values', async () => {
    vi.mocked(GetLabelUsage).mockResolvedValue([
      { key: 'region', values: [{ value: 'eu', count: 1 }] },
      { key: 'tier', values: [{ value: 'unique', count: 1 }] },
    ])
    const wrapper = await card({ region: 'eu', tier: 'unique' })
    expect(wrapper.find('.new-value-hint').exists()).toBe(false)
    await input(wrapper, 3, 'new')
    expect(wrapper.findAll('.new-value-hint')).toHaveLength(1)
    expect(wrapper.text()).toContain('Preview checks the current state')
    await input(wrapper, 1, 'uk')
    expect(wrapper.findAll('.new-value-hint')).toHaveLength(2)
    await wrapper.findAll('ui5-button[icon="decline"]')[0].trigger('click')
    expect(wrapper.findAll('.new-value-hint')).toHaveLength(1)
    await input(wrapper, 1, 'unique')
    expect(wrapper.find('.new-value-hint').exists()).toBe(false)
    wrapper.unmount()
  })

  it('distinguishes an added empty value from an unchanged empty value', async () => {
    const added = await card({})
    await button(added, 'Add label').trigger('click')
    expect(added.find('.new-value-hint').exists()).toBe(false)
    await input(added, 0, 'empty-key')
    expect(added.find('.new-value-hint').exists()).toBe(true)
    added.unmount()
    const unchanged = await card({ 'empty-key': '' })
    expect(unchanged.find('.new-value-hint').exists()).toBe(false)
    unchanged.unmount()
  })

  it('does not hint values already used and lets the authoritative preview replace a cached hint', async () => {
    vi.mocked(GetLabelUsage).mockResolvedValue([{ key: 'tier', values: [{ value: 'prod', count: 2 }] }])
    const wrapper = await card()
    await input(wrapper, 1, 'prod')
    expect(wrapper.find('.new-value-hint').exists()).toBe(false)
    await input(wrapper, 1, 'new')
    expect(wrapper.find('.new-value-hint').exists()).toBe(true)
    expect(button(wrapper, 'Apply').attributes('disabled')).toBe('true')
    vi.mocked(PlanTenantLabels).mockResolvedValueOnce(result({ labels: { tier: 'new' }, warnings: [], executionChanges: [] }))
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    expect(wrapper.find('.new-value-hint').exists()).toBe(false)
    expect(button(wrapper, 'Apply').attributes('disabled')).toBe('false')
    expect(wrapper.find('ui5-checkbox').exists()).toBe(false)
    wrapper.unmount()
  })

  it('does not infer new values when loading usage fails', async () => {
    vi.mocked(GetLabelUsage).mockRejectedValueOnce(new Error('usage unavailable'))
    const wrapper = await card()
    await input(wrapper, 1, 'new')
    expect(wrapper.find('.new-value-hint').exists()).toBe(false)
    wrapper.unmount()
  })

  it('updates the hint baseline after saving and suppresses hints until usage refreshes', async () => {
    const refresh = deferred<Awaited<ReturnType<typeof GetLabelUsage>>>()
    vi.mocked(GetLabelUsage).mockResolvedValueOnce([]).mockReturnValueOnce(refresh.promise)
    const saved = result({ labels: { tier: 'new' }, executionChanges: [] })
    vi.mocked(PlanTenantLabels).mockResolvedValueOnce(saved)
    vi.mocked(ApplyTenantLabels).mockResolvedValueOnce(saved)
    const wrapper = await card()
    await input(wrapper, 1, 'new')
    expect(wrapper.find('.new-value-hint').exists()).toBe(true)
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    await button(wrapper, 'Apply').trigger('click')
    await flushPromises()
    await button(wrapper, 'Add label').trigger('click')
    await input(wrapper, 2, 'region')
    await input(wrapper, 3, 'eu')
    expect(wrapper.find('.new-value-hint').exists()).toBe(false)
    refresh.resolve([{ key: 'tier', values: [{ value: 'new', count: 1 }] }])
    await flushPromises()
    expect(wrapper.findAll('.new-value-hint')).toHaveLength(1)
    await wrapper.findAll('ui5-button[icon="decline"]')[1].trigger('click')
    expect(wrapper.find('.new-value-hint').exists()).toBe(false)
    wrapper.unmount()
  })

  it('rejects a value-only row instead of silently dropping it', async () => {
    const wrapper = await card({})
    await button(wrapper, 'Add label').trigger('click')
    await input(wrapper, 1, 'prod')
    await button(wrapper, 'Preview').trigger('click')
    expect(PlanTenantLabels).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('A label value must have a key')
    expect(button(wrapper, 'Apply').attributes('disabled')).toBe('true')
    wrapper.unmount()
  })

  it('still ignores a completely blank row', async () => {
    const wrapper = await card({})
    await button(wrapper, 'Add label').trigger('click')
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    expect(PlanTenantLabels).toHaveBeenCalledWith(2, {})
    wrapper.unmount()
  })

  it('does not bind an old preview to input edited while the request was pending', async () => {
    const pending = deferred<LabelPlanResult>()
    vi.mocked(PlanTenantLabels).mockReturnValueOnce(pending.promise)
    const wrapper = await card()
    await button(wrapper, 'Preview').trigger('click')
    await input(wrapper, 1, 'prod')
    pending.resolve(result({ executionChanges: [] }))
    await flushPromises()
    expect(PlanTenantLabels).toHaveBeenCalledWith(2, { tier: 'test' })
    expect(wrapper.text()).toContain('Labels changed after the preview')
    expect(button(wrapper, 'Apply').attributes('disabled')).toBe('true')
    wrapper.unmount()
  })

  it('refreshes usage and rebuilds rows from the saved response', async () => {
    const saved = result({ labels: { region: 'eu', tier: 'prod' }, executionChanges: [] })
    vi.mocked(ApplyTenantLabels).mockResolvedValue(saved)
    vi.mocked(GetLabelUsage).mockResolvedValueOnce([]).mockResolvedValueOnce([{ key: 'tier', values: [{ value: 'prod', count: 2 }] }])
    const wrapper = await card()
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    await button(wrapper, 'Apply').trigger('click')
    await flushPromises()
    expect(GetLabelUsage).toHaveBeenCalledTimes(2)
    expect(GetTenantTopologies).toHaveBeenCalledTimes(2)
    expect(wrapper.findAll('ui5-input').map(i => readStringValue(i.element) ?? i.attributes('value'))).toEqual(['region', 'eu', 'tier', 'prod'])
    expect(wrapper.find('ui5-suggestion-item[additional-text="2"]').exists()).toBe(true)
    expect(wrapper.emitted('updated')).toEqual([[saved.labels]])
    expect(wrapper.find('[role="status"]').text()).toBe('Labels saved.')
    wrapper.unmount()
  })

  it('preserves additional edits made during apply and requires another preview', async () => {
    const pending = deferred<LabelPlanResult>()
    vi.mocked(ApplyTenantLabels).mockReturnValueOnce(pending.promise)
    const wrapper = await card()
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    await button(wrapper, 'Apply').trigger('click')
    await input(wrapper, 1, 'prod')
    pending.resolve(result({ executionChanges: [] }))
    await flushPromises()
    expect(ApplyTenantLabels).toHaveBeenCalledWith(2, { tier: 'test' }, false)
    expect(readStringValue(wrapper.findAll('ui5-input')[1].element)).toBe('prod')
    expect(button(wrapper, 'Apply').attributes('disabled')).toBe('true')
    expect(window.$toast.success).toHaveBeenCalledWith(expect.stringContaining('remaining edits'))
    wrapper.unmount()
  })

  it('ignores a membership load from the previous tenant', async () => {
    const pending = deferred<TenantTopologyMembership[]>()
    vi.mocked(GetTenantTopologies).mockReturnValueOnce(pending.promise).mockResolvedValueOnce([{ topologyId: 9, topology: 'new-topology', transportMode: 'DIRECT', stage: 'prod', status: 'MEMBER' }])
    const wrapper = await card()
    await wrapper.setProps({ tenantId: 3, labels: { tier: 'prod' } })
    await flushPromises()
    pending.resolve([{ topologyId: 7, topology: 'old-topology', transportMode: 'DIRECT', stage: 'test', status: 'MEMBER' }])
    await flushPromises()
    expect(wrapper.text()).toContain('new-topology')
    expect(wrapper.text()).not.toContain('old-topology')
    wrapper.unmount()
  })

  it('ignores a preview error from the previous tenant', async () => {
    const pending = deferred<LabelPlanResult>()
    vi.mocked(PlanTenantLabels).mockReturnValueOnce(pending.promise)
    const wrapper = await card()
    await button(wrapper, 'Preview').trigger('click')
    await wrapper.setProps({ tenantId: 3, labels: { tier: 'prod' } })
    await flushPromises()
    pending.reject(new Error('old tenant failed'))
    await flushPromises()
    expect(wrapper.text()).not.toContain('old tenant failed')
    expect(wrapper.find('[role="status"]').text()).toBe('')
    expect(button(wrapper, 'Preview').attributes('disabled')).toBe('false')
    wrapper.unmount()
  })

  it('handles malformed error details without treating them as a label plan', async () => {
    vi.mocked(PlanTenantLabels).mockRejectedValueOnce({ message: 'Invalid response', data: { errors: { violations: 'bad' } } })
    const wrapper = await card()
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Invalid response')
    expect(button(wrapper, 'Apply').attributes('disabled')).toBe('true')
    wrapper.unmount()
  })

  it('reports a refresh failure as a saved edit, not a failed apply', async () => {
    vi.mocked(ApplyTenantLabels).mockResolvedValue(result({ executionChanges: [] }))
    vi.mocked(GetLabelUsage).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('usage unavailable'))
    const wrapper = await card()
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    await button(wrapper, 'Apply').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('updated')).toHaveLength(1)
    expect(wrapper.text()).toContain('Labels were saved, but refreshing')
    expect(wrapper.find('[role="status"]').text()).toContain('Labels were saved, but refreshing')
    expect(button(wrapper, 'Apply').attributes('disabled')).toBe('true')
    wrapper.unmount()
  })

  it('warns inline when a value-only or duplicate-key row invalidates an existing preview', async () => {
    const wrapper = await card()
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    expect(button(wrapper, 'Apply').attributes('disabled')).toBe('false')

    await button(wrapper, 'Add label').trigger('click')
    await input(wrapper, 3, 'orphan')
    expect(button(wrapper, 'Apply').attributes('disabled')).toBe('true')
    expect(wrapper.text()).toContain('A label value must have a key')

    await input(wrapper, 2, 'tier')
    await input(wrapper, 3, 'test')
    expect(button(wrapper, 'Apply').attributes('disabled')).toBe('true')
    expect(wrapper.text()).toContain('Each label key may appear only once')
    wrapper.unmount()
  })

  it('announces one preview summary instead of every warning', async () => {
    vi.mocked(PlanTenantLabels).mockResolvedValueOnce(result({ warnings: [{ code: 'NEW_VALUE', message: 'detailed warning' }] }))
    const wrapper = await card()
    expect(wrapper.find('[role="status"]').text()).toBe('')
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    const summary = wrapper.find('[role="status"]').text()
    expect(summary).toContain('Label preview complete')
    expect(summary).toContain('1 warning')
    expect(summary).not.toContain('detailed warning')
    expect(wrapper.findAll('[role="status"]')).toHaveLength(1)
    wrapper.unmount()
  })
})
