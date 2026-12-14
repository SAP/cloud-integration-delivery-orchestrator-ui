import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import DeliveryTopologyView from './DeliveryTopologyView.vue'
import { DeleteTopology, ExportTopologyYaml, GetTopologies, GetTopology, GetTopologyRevisions } from '@/service/api'
import { deferred, topologyDetail, topologyPreview } from '@/test/topologyFixtures'
import type { TopologyDetail, TopologySummary } from '@/service/model'

const { draw, patch } = vi.hoisted(() => ({ draw: vi.fn(), patch: vi.fn(() => 'patch') }))
vi.mock('diff', () => ({ createTwoFilesPatch: patch }))
vi.mock('diff2html/lib-esm/ui/js/diff2html-ui-base', () => ({ Diff2HtmlUI: class { draw() { draw() } } }))
vi.mock('@ui5/webcomponents/dist/Button.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Tag.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Text.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Title.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/TabContainer.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Tab.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Select.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Option.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/BusyIndicator.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Dialog.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/MessageStrip.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Toolbar.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/ToolbarButton.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/copy.js', () => ({}))
vi.mock('@ui5/webcomponents-icons/dist/download.js', () => ({}))
vi.mock('@/components/DataTable.vue', () => ({ default: {
  name: 'DataTable', props: ['data', 'rowClick', 'handleAdd', 'customToolBars'],
  template: '<div><button v-for="row in data" :key="row.id" @click="rowClick(row)">{{ row.name }}</button><button v-if="handleAdd" @click="handleAdd()">Create</button><button v-for="bar in customToolBars ?? []" :key="bar.text" @click="bar.func(data.slice(0, 1))">{{ bar.text }}</button></div>',
} }))
vi.mock('@/components/ResolvedTopologyPanel.vue', () => ({ default: { name: 'ResolvedTopologyPanel', template: '<div />' } }))
vi.mock('@/components/TopologyGraph.vue', () => ({ default: { name: 'TopologyGraph', template: '<div />' } }))
vi.mock('@/components/TopologyTmsView.vue', () => ({ default: { name: 'TopologyTmsView', template: '<div />' } }))
vi.mock('@/components/TopologyFormEditor.vue', () => ({ default: {
  name: 'TopologyFormEditor', props: ['open', 'topologyId', 'baseRevision', 'initialDocument', 'tenants', 'labelUsage', 'conflictReloading', 'conflictError'], emits: ['applied', 'conflict', 'close'], template: '<div />',
} }))
vi.mock('@/components/TopologyImportDialog.vue', () => ({ default: {
  name: 'TopologyImportDialog', props: ['open', 'topologyId', 'baseRevision', 'initialYaml', 'conflictReloading', 'conflictError'], emits: ['applied', 'conflict', 'close'], template: '<div />',
} }))
vi.mock('@/composables/useAuth', () => ({ useAuth: () => ({ hasScope: () => true }) }))
vi.mock('@/service/api', () => ({
  DeleteTopology: vi.fn(),
  ExportTopologyYaml: vi.fn(),
  GetCpiTenants: vi.fn(),
  GetLabelUsage: vi.fn(),
  GetTopologies: vi.fn(),
  GetTopology: vi.fn(),
  GetTopologyRevisions: vi.fn(),
  GetTopologyTmsView: vi.fn(),
}))

describe('DeliveryTopologyView response and revision consistency', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    patch.mockReturnValue('patch')
    vi.mocked(GetTopologies).mockResolvedValue([topologyDetail(1), topologyDetail(2, 4)])
    vi.mocked(GetTopology).mockImplementation(id => Promise.resolve(topologyDetail(id, id + 2)))
    vi.mocked(GetTopologyRevisions).mockImplementation(id => Promise.resolve([
      { revision: id + 2, createdBy: 'tester', createdAt: '2026-12-08T00:00:00Z' },
      { revision: id + 1, createdBy: 'tester', createdAt: '2026-12-07T00:00:00Z' },
    ]))
    vi.mocked(ExportTopologyYaml).mockImplementation((id, revision) => Promise.resolve(`yaml-${id}-r${revision}`))
    Object.defineProperty(window, '$toast', { configurable: true, value: { success: vi.fn(), error: vi.fn() } })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } })
  })

  async function view() {
    const wrapper = mount(DeliveryTopologyView)
    await flushPromises()
    return wrapper
  }

  async function select(wrapper: VueWrapper, id: number) {
    const row = wrapper.findAll('button').find(b => b.text() === `topology-${id}`)
    if (!row) throw new Error('Missing topology row')
    await row.trigger('click')
  }

  function button(wrapper: VueWrapper, text: string) {
    const found = wrapper.findAll('ui5-button').find(b => b.text() === text)
    if (!found) throw new Error(`Missing button: ${text}`)
    return found
  }

  async function create(wrapper: VueWrapper) {
    const action = wrapper.findAll('button').find(b => b.text() === 'Create')
    if (!action) throw new Error('Missing Create button')
    await action.trigger('click')
  }

  it.each([undefined, 1])('selects the newly created topology instead of the previous selection %s', async (previous) => {
    const wrapper = await view()
    if (previous !== undefined) {
      await select(wrapper, previous)
      await flushPromises()
    }
    await create(wrapper)
    vi.mocked(GetTopologies).mockResolvedValueOnce([topologyDetail(1), topologyDetail(2, 4), topologyDetail(3, 1)])
    vi.mocked(GetTopology).mockResolvedValueOnce(topologyDetail(3, 1))
    wrapper.findComponent({ name: 'TopologyImportDialog' }).vm.$emit('applied', topologyPreview({ topologyId: 3, revision: 1 }))
    await flushPromises()
    expect(GetTopology).toHaveBeenLastCalledWith(3)
    expect(ExportTopologyYaml).toHaveBeenLastCalledWith(3, 1)
    expect(wrapper.find('ui5-title').text()).toBe('topology-3')
    expect(wrapper.find('[role="status"]').text()).toBe('Topology created.')
    wrapper.unmount()
  })

  it('preserves an explicit new selection made during a creation refresh', async () => {
    const wrapper = await view()
    await select(wrapper, 1)
    await flushPromises()
    await create(wrapper)
    const refresh = deferred<TopologySummary[]>()
    vi.mocked(GetTopologies).mockReturnValueOnce(refresh.promise)
    wrapper.findComponent({ name: 'TopologyImportDialog' }).vm.$emit('applied', topologyPreview({ topologyId: 3, revision: 1 }))
    await select(wrapper, 2)
    await flushPromises()
    refresh.resolve([topologyDetail(1), topologyDetail(2, 4), topologyDetail(3, 1)])
    await flushPromises()
    expect(GetTopology).not.toHaveBeenCalledWith(3)
    expect(wrapper.find('ui5-title').text()).toBe('topology-2')
    wrapper.unmount()
  })

  it('keeps the current selection if refreshing after creation fails', async () => {
    const wrapper = await view()
    await select(wrapper, 1)
    await flushPromises()
    await create(wrapper)
    vi.mocked(GetTopologies).mockRejectedValueOnce(new Error('list refresh failed'))
    wrapper.findComponent({ name: 'TopologyImportDialog' }).vm.$emit('applied', topologyPreview({ topologyId: 3, revision: 1 }))
    await flushPromises()
    expect(GetTopology).not.toHaveBeenCalledWith(3)
    expect(wrapper.find('ui5-title').text()).toBe('topology-1')
    expect(wrapper.text()).toContain('list refresh failed')
    expect(wrapper.find('[role="status"]').text()).toBe('Topology created. The topology list could not be refreshed.')
    wrapper.unmount()
  })

  it('exports the revision returned by the detail request', async () => {
    const wrapper = await view()
    await select(wrapper, 1)
    await flushPromises()
    expect(ExportTopologyYaml).toHaveBeenCalledWith(1, 3)
    expect(ExportTopologyYaml).not.toHaveBeenCalledWith(1)
    expect(wrapper.find('pre').text()).toBe('yaml-1-r3')
    expect(wrapper.text()).toContain('revision 3')
    wrapper.unmount()
  })

  it('does not let the previous row response replace the latest selection', async () => {
    const old = deferred<TopologyDetail>()
    vi.mocked(GetTopology).mockImplementation(id => id === 1 ? old.promise : Promise.resolve(topologyDetail(2, 4)))
    const wrapper = await view()
    await select(wrapper, 1)
    await select(wrapper, 2)
    await flushPromises()
    old.resolve(topologyDetail(1, 3))
    await flushPromises()
    expect(wrapper.find('pre').text()).toBe('yaml-2-r4')
    expect(ExportTopologyYaml).not.toHaveBeenCalledWith(1, 3)
    expect(wrapper.find('ui5-title').text()).toBe('topology-2')
    wrapper.unmount()
  })

  it('ignores a pending comparison after selecting another topology', async () => {
    const wrapper = await view()
    await select(wrapper, 1)
    await flushPromises()
    const from = deferred<string>()
    const to = deferred<string>()
    vi.mocked(ExportTopologyYaml).mockImplementation((id, revision) => id === 1 ? revision === 2 ? from.promise : to.promise : Promise.resolve(`yaml-${id}-r${revision}`))
    await button(wrapper, 'Compare').trigger('click')
    await select(wrapper, 2)
    await flushPromises()
    from.resolve('old a')
    to.resolve('old b')
    await flushPromises()
    expect(draw).not.toHaveBeenCalled()
    expect(patch).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('ignores an old comparison when its requested versions change', async () => {
    const wrapper = await view()
    await select(wrapper, 1)
    await flushPromises()
    const from = deferred<string>()
    const to = deferred<string>()
    vi.mocked(ExportTopologyYaml).mockImplementation((_, revision) => revision === 2 ? from.promise : to.promise)
    await button(wrapper, 'Compare').trigger('click')
    wrapper.findAll('ui5-select')[0].element.dispatchEvent(new CustomEvent('change', { detail: { selectedOption: { value: '1' } } }))
    from.resolve('old a')
    to.resolve('old b')
    await flushPromises()
    expect(draw).not.toHaveBeenCalled()
    vi.mocked(ExportTopologyYaml).mockImplementation((id, revision) => Promise.resolve(`yaml-${id}-r${revision}`))
    await button(wrapper, 'Compare').trigger('click')
    await flushPromises()
    expect(patch).toHaveBeenCalledWith('revision 1', 'revision 3', 'yaml-1-r1', 'yaml-1-r3')
    expect(draw).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('handles clipboard failures without claiming a successful copy', async () => {
    vi.mocked(navigator.clipboard.writeText).mockRejectedValueOnce(new Error('permission denied'))
    const wrapper = await view()
    await select(wrapper, 1)
    await flushPromises()
    await button(wrapper, 'Copy').trigger('click')
    await flushPromises()
    expect(window.$toast.error).toHaveBeenCalledWith('Unable to copy YAML: permission denied')
    expect(wrapper.find('[role="status"]').text()).toBe('Unable to copy YAML: permission denied')
    expect(window.$toast.success).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('does not reselect the old topology after an apply-triggered refresh', async () => {
    const wrapper = await view()
    await select(wrapper, 1)
    await flushPromises()
    await button(wrapper, 'Import YAML as new revision').trigger('click')
    const refresh = deferred<TopologySummary[]>()
    vi.mocked(GetTopologies).mockReturnValueOnce(refresh.promise)
    wrapper.findComponent({ name: 'TopologyImportDialog' }).vm.$emit('applied', topologyPreview({ topologyId: 1, revision: 4 }))
    await select(wrapper, 2)
    await flushPromises()
    refresh.resolve([topologyDetail(1, 4), topologyDetail(2, 4)])
    await flushPromises()
    expect(GetTopology).toHaveBeenCalledTimes(2)
    expect(wrapper.find('ui5-title').text()).toBe('topology-2')
    wrapper.unmount()
  })

  it('keeps the import target stable while reloading after a conflict', async () => {
    const wrapper = await view()
    await select(wrapper, 1)
    await flushPromises()
    await button(wrapper, 'Import YAML as new revision').trigger('click')
    const dialog = wrapper.findComponent({ name: 'TopologyImportDialog' })
    const reload = deferred<TopologyDetail>()
    vi.mocked(GetTopology).mockReturnValueOnce(reload.promise)
    dialog.vm.$emit('conflict')
    await flushPromises()
    expect(dialog.props('conflictReloading')).toBe(true)
    expect(dialog.props('topologyId')).toBe(1)
    expect(dialog.props('initialYaml')).toBe('yaml-1-r3')
    reload.resolve(topologyDetail(1, 4))
    await flushPromises()
    expect(dialog.props('conflictReloading')).toBe(false)
    expect(dialog.props('conflictError')).toBe('')
    expect(dialog.props('topologyId')).toBe(1)
    expect(dialog.props('baseRevision')).toBe(4)
    expect(dialog.props('initialYaml')).toBe('yaml-1-r3')
    wrapper.unmount()
  })

  it('reports a 404 conflict reload failure to the import dialog when the topology was deleted', async () => {
    const wrapper = await view()
    await select(wrapper, 1)
    await flushPromises()
    await button(wrapper, 'Import YAML as new revision').trigger('click')
    const dialog = wrapper.findComponent({ name: 'TopologyImportDialog' })
    vi.mocked(GetTopology).mockRejectedValueOnce({ status: 404, message: 'topology not found', data: { code: 'TOPOLOGY_NOT_FOUND' } })
    vi.mocked(GetTopologies).mockResolvedValueOnce([topologyDetail(2, 4)])
    dialog.vm.$emit('conflict')
    await flushPromises()
    expect(dialog.props('conflictReloading')).toBe(false)
    expect(dialog.props('baseRevision')).toBe(3)
    expect(dialog.props('conflictError')).toContain('no longer exists')
    expect(wrapper.find('ui5-title').exists()).toBe(false)
    wrapper.unmount()
  })

  it('reports a transient conflict reload failure to the import dialog instead of swallowing it', async () => {
    const wrapper = await view()
    await select(wrapper, 1)
    await flushPromises()
    await button(wrapper, 'Import YAML as new revision').trigger('click')
    const dialog = wrapper.findComponent({ name: 'TopologyImportDialog' })
    vi.mocked(GetTopology).mockRejectedValueOnce(new Error('backend unavailable'))
    dialog.vm.$emit('conflict')
    await flushPromises()
    expect(dialog.props('conflictReloading')).toBe(false)
    expect(dialog.props('baseRevision')).toBe(3)
    expect(dialog.props('conflictError')).toContain('backend unavailable')
    wrapper.unmount()
  })

  it('clears a previous page error after a subsequent delete and refresh succeed', async () => {
    vi.mocked(DeleteTopology).mockRejectedValueOnce(new Error('delete failed')).mockResolvedValueOnce(1 as never)
    const wrapper = await view()
    await wrapper.findAll('button').find(b => b.text() === 'Delete')!.trigger('click')
    await wrapper.findAll('ui5-toolbar-button').find(b => b.attributes('text') === 'Delete')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('delete failed')
    await wrapper.findAll('button').find(b => b.text() === 'Delete')!.trigger('click')
    await wrapper.findAll('ui5-toolbar-button').find(b => b.attributes('text') === 'Delete')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('delete failed')
    wrapper.unmount()
  })

  it('announces an update on the page that remains open after the import closes', async () => {
    const wrapper = await view()
    await select(wrapper, 1)
    await flushPromises()
    await button(wrapper, 'Import YAML as new revision').trigger('click')
    vi.mocked(GetTopology).mockResolvedValueOnce(topologyDetail(1, 4))
    wrapper.findComponent({ name: 'TopologyImportDialog' }).vm.$emit('applied', topologyPreview({ topologyId: 1, revision: 4 }))
    await flushPromises()
    expect(wrapper.find('[role="status"]').text()).toBe('Topology updated.')
    expect(wrapper.findAll('[role="status"]')).toHaveLength(1)
    wrapper.unmount()
  })
})
