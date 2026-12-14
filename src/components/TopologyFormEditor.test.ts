import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import TopologyFormEditor from './TopologyFormEditor.vue'
import { CreateTopologyDocument, UpdateTopologyDocument } from '@/service/api'
import { topologyPreview } from '@/test/topologyFixtures'
import type { CpiTenant, LabelUsage, TopologyDocument } from '@/service/model'

vi.mock('@ui5/webcomponents/dist/Dialog.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Button.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/BusyIndicator.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/CheckBox.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Input.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Label.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/MessageStrip.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Option.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Select.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/SuggestionItem.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Tag.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Text.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Toolbar.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/ToolbarButton.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/add.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/decline.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/delete.js', () => ({}))
vi.mock('@/components/ResolvedTopologyPanel.vue', () => ({
  default: { name: 'ResolvedTopologyPanel', props: ['resolvedTopology', 'violations', 'rejections', 'warnings', 'changes'], template: '<div class="mock-panel" />' },
}))
vi.mock('@/components/TopologyGraph.vue', () => ({
  default: { name: 'TopologyGraph', template: '<div class="mock-graph" />' },
}))
vi.mock('@/service/api', () => ({
  CreateTopologyDocument: vi.fn(),
  UpdateTopologyDocument: vi.fn(),
}))

const tenants: CpiTenant[] = [
  { ID: 1, Name: 'dev-01', Labels: { env: 'dev' } } as unknown as CpiTenant,
  { ID: 2, Name: 'prod-01', Labels: { env: 'prod', region: 'eu' } } as unknown as CpiTenant,
  { ID: 3, Name: 'prod-02', Labels: { env: 'prod', region: 'us' } } as unknown as CpiTenant,
]

const labelUsage: LabelUsage[] = [
  { key: 'env', values: [{ value: 'dev', count: 1 }, { value: 'prod', count: 2 }] },
  { key: 'region', values: [{ value: 'eu', count: 1 }, { value: 'us', count: 1 }] },
]

const initialDoc: TopologyDocument = {
  schemaVersion: 1,
  kind: 'DeliveryTopology',
  name: 'commerce-prod',
  transportMode: 'TMS',
  stages: [
    { name: 'src', members: { tenants: ['dev-01'] } },
    { name: 'prod', upstream: 'src', members: { selector: { env: 'prod' } }, entry: { requireApproval: true } },
  ],
}

describe('TopologyFormEditor', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows live selector match count/names and runs debounced dryRun on edit', async () => {
    vi.mocked(UpdateTopologyDocument).mockResolvedValue({
      dryRun: true,
      result: topologyPreview({ topologyId: 7, revision: 4, changed: true, referencedRuleCount: 2 }),
    })

    const wrapper = mount(TopologyFormEditor, {
      props: {
        open: true,
        topologyId: 7,
        baseRevision: 3,
        initialDocument: initialDoc,
        tenants,
        labelUsage,
      },
    })

    // Live selector match count and matched tenant names appear immediately.
    expect(wrapper.text()).toContain('Matches 2 tenants:')
    expect(wrapper.text()).toContain('prod-01, prod-02')

    // Debounced dryRun fires after 300ms with baseRevision=3 and dryRun=true.
    expect(UpdateTopologyDocument).not.toHaveBeenCalled()
    vi.advanceTimersByTime(300)
    await flushPromises()
    expect(UpdateTopologyDocument).toHaveBeenCalledTimes(1)
    expect(UpdateTopologyDocument).toHaveBeenCalledWith(7, 3, expect.objectContaining({ name: 'commerce-prod' }), true)
    expect(wrapper.text()).toContain('2 rules referencing')

    // Editing description debounces another dryRun.
    const descInput = wrapper.findAll('ui5-input')[1]
    Object.defineProperty(descInput.element, 'value', { configurable: true, writable: true, value: 'updated desc' })
    await descInput.trigger('input')
    expect(UpdateTopologyDocument).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(300)
    await flushPromises()
    expect(UpdateTopologyDocument).toHaveBeenCalledTimes(2)
    expect(UpdateTopologyDocument).toHaveBeenLastCalledWith(
      7,
      3,
      expect.objectContaining({ description: 'updated desc' }),
      true,
    )
    wrapper.unmount()
  })

  it('applies with baseRevision and surfaces 409 TOPOLOGY_REVISION_CONFLICT', async () => {
    vi.mocked(UpdateTopologyDocument)
      .mockResolvedValueOnce({
        dryRun: true,
        result: topologyPreview({ topologyId: 7, revision: 4, changed: true }),
      })
      .mockRejectedValueOnce({
        status: 409,
        message: 'topology has been modified by someone else',
        data: { code: 'TOPOLOGY_REVISION_CONFLICT', message: 'topology has been modified by someone else' },
      })

    const wrapper = mount(TopologyFormEditor, {
      props: {
        open: true,
        topologyId: 7,
        baseRevision: 3,
        initialDocument: initialDoc,
        tenants,
        labelUsage,
      },
    })

    vi.advanceTimersByTime(300)
    await flushPromises()

    const applyBtn = wrapper.findAll('ui5-toolbar-button').find(b => b.attributes('text') === 'Apply')
    expect(applyBtn).toBeDefined()
    await applyBtn!.trigger('click')
    await flushPromises()

    expect(UpdateTopologyDocument).toHaveBeenLastCalledWith(7, 3, expect.any(Object), false)
    expect(wrapper.emitted('conflict')).toHaveLength(1)
    expect(wrapper.text()).toContain('modified by someone else')
    wrapper.unmount()
  })

  describe('after a revision conflict the parent reloads a newer baseRevision (P2 Decision 10)', () => {
    const latestDoc: TopologyDocument = {
      ...initialDoc,
      stages: [
        initialDoc.stages[0],
        { name: 'prod', upstream: 'src', members: { selector: { env: 'prod', region: 'eu' } } },
      ],
    }
    const conflictError = {
      status: 409,
      message: 'topology has been modified by someone else',
      data: { code: 'TOPOLOGY_REVISION_CONFLICT' },
    }

    async function mountInConflict() {
      vi.mocked(UpdateTopologyDocument)
        .mockResolvedValueOnce({ dryRun: true, result: topologyPreview({ topologyId: 7, revision: 4, changed: true }) })
        .mockRejectedValueOnce(conflictError)
        .mockResolvedValue({ dryRun: true, result: topologyPreview({ topologyId: 7, revision: 6, changed: true }) })
      const wrapper = mount(TopologyFormEditor, {
        props: { open: true, topologyId: 7, baseRevision: 3, initialDocument: initialDoc, tenants, labelUsage },
      })
      vi.advanceTimersByTime(300)
      await flushPromises()
      const applyBtn = wrapper.findAll('ui5-toolbar-button').find(b => b.attributes('text') === 'Apply')
      await applyBtn!.trigger('click')
      await flushPromises()
      expect(wrapper.emitted('conflict')).toHaveLength(1)

      // Parent reloads: newer revision and latest document arrive as props.
      await wrapper.setProps({ baseRevision: 5, initialDocument: latestDoc })
      vi.advanceTimersByTime(300)
      await flushPromises()
      return wrapper
    }

    const applyButton = (wrapper: Awaited<ReturnType<typeof mountInConflict>>) =>
      wrapper.findAll('ui5-toolbar-button').find(b => b.attributes('text') === 'Apply')!

    it('keeps the conflict notice and blocks Apply after the new revision is previewed', async () => {
      const wrapper = await mountInConflict()

      expect(UpdateTopologyDocument).toHaveBeenLastCalledWith(7, 5, expect.objectContaining({ name: 'commerce-prod' }), true)
      expect(wrapper.text()).toContain('now revision 5')
      expect(wrapper.find('.keep-edits-btn').exists()).toBe(true)
      expect(applyButton(wrapper).attributes('disabled')).toBe('true')
      wrapper.unmount()
    })

    it('keeping the edits clears the conflict and applies against the new revision', async () => {
      const wrapper = await mountInConflict()

      await wrapper.find('.keep-edits-btn').trigger('click')
      vi.advanceTimersByTime(300)
      await flushPromises()

      expect(wrapper.find('.keep-edits-btn').exists()).toBe(false)
      expect(applyButton(wrapper).attributes('disabled')).toBe('false')
      await applyButton(wrapper).trigger('click')
      await flushPromises()
      expect(UpdateTopologyDocument).toHaveBeenLastCalledWith(7, 5, expect.any(Object), false)
      wrapper.unmount()
    })

    it('discarding the edits reloads the latest document', async () => {
      const wrapper = await mountInConflict()

      await wrapper.find('.discard-edits-btn').trigger('click')
      vi.advanceTimersByTime(300)
      await flushPromises()

      expect(wrapper.find('.keep-edits-btn').exists()).toBe(false)
      expect(UpdateTopologyDocument).toHaveBeenLastCalledWith(
        7,
        5,
        expect.objectContaining({
          stages: expect.arrayContaining([
            expect.objectContaining({ name: 'prod', members: { selector: { env: 'prod', region: 'eu' } } }),
          ]),
        }),
        true,
      )
      wrapper.unmount()
    })
  })

  it('creates a new topology via CreateTopologyDocument when topologyId is omitted', async () => {
    vi.mocked(CreateTopologyDocument)
      .mockResolvedValueOnce({ dryRun: true, result: topologyPreview({ topologyId: 0, revision: 1, changed: true }) })
      .mockResolvedValueOnce({ dryRun: false, result: topologyPreview({ topologyId: 9, revision: 1, changed: true }) })

    const wrapper = mount(TopologyFormEditor, {
      props: {
        open: true,
        tenants,
        labelUsage,
      },
    })

    vi.advanceTimersByTime(300)
    await flushPromises()
    expect(CreateTopologyDocument).toHaveBeenCalledWith(expect.any(Object), true)

    const applyBtn = wrapper.findAll('ui5-toolbar-button').find(b => b.attributes('text') === 'Apply')
    await applyBtn!.trigger('click')
    await flushPromises()

    expect(CreateTopologyDocument).toHaveBeenLastCalledWith(expect.any(Object), false)
    expect(wrapper.emitted('applied')).toHaveLength(1)
    wrapper.unmount()
  })
})
