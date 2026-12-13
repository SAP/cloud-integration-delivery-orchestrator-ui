import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import TopologyImportDialog from './TopologyImportDialog.vue'
import { CreateTopologyYaml, UpdateTopologyYaml } from '@/service/api'
import { deferred, topologyPreview } from '@/test/topologyFixtures'
import { readStringValue } from '@/service/topologyGuards'
import type { TopologyPreview } from '@/service/model'

vi.mock('@ui5/webcomponents/dist/Dialog.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/TextArea.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Toolbar.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/ToolbarButton.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/MessageStrip.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Text.js', () => ({}))
vi.mock('@ui5/webcomponents/dist/Tag.js', () => ({}))
vi.mock('./ResolvedTopologyPanel.vue', () => ({ default: { name: 'ResolvedTopologyPanel', template: '<div />' } }))
vi.mock('@/service/api', () => ({ CreateTopologyYaml: vi.fn(), UpdateTopologyYaml: vi.fn() }))

describe('TopologyImportDialog input and request correctness', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(CreateTopologyYaml).mockResolvedValue({ dryRun: true, result: topologyPreview() })
    vi.mocked(UpdateTopologyYaml).mockResolvedValue({ dryRun: true, result: topologyPreview() })
  })

  function button(wrapper: VueWrapper, text: string) {
    const found = wrapper.findAll('ui5-toolbar-button').find(b => b.attributes('text') === text)
    if (!found) throw new Error(`Missing button: ${text}`)
    return found
  }

  async function edit(wrapper: VueWrapper, value: string) {
    const textarea = wrapper.find('ui5-textarea')
    Object.defineProperty(textarea.element, 'value', { configurable: true, writable: true, value })
    await textarea.trigger('input')
  }

  it('emits no applied event for a dry-run or failed creation', async () => {
    vi.mocked(CreateTopologyYaml).mockResolvedValueOnce({ dryRun: true, result: topologyPreview() }).mockRejectedValueOnce(new Error('creation failed'))
    const wrapper = mount(TopologyImportDialog, { props: { open: true, initialYaml: 'yaml' } })
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('applied')).toBeUndefined()
    expect(wrapper.emitted('close')).toBeUndefined()
    await button(wrapper, 'Apply').trigger('click')
    await flushPromises()
    expect(CreateTopologyYaml).toHaveBeenLastCalledWith('yaml', false)
    expect(wrapper.emitted('applied')).toBeUndefined()
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(wrapper.text()).toContain('creation failed')
    wrapper.unmount()
  })

  it('initializes an already open dialog and keeps preview bound to its submitted YAML', async () => {
    const pending = deferred<{ dryRun: boolean; result: TopologyPreview }>()
    vi.mocked(CreateTopologyYaml).mockReturnValueOnce(pending.promise)
    const wrapper = mount(TopologyImportDialog, { props: { open: true, initialYaml: 'old yaml' } })
    await button(wrapper, 'Preview').trigger('click')
    await edit(wrapper, 'new yaml')
    pending.resolve({ dryRun: true, result: topologyPreview() })
    await flushPromises()
    expect(CreateTopologyYaml).toHaveBeenCalledWith('old yaml', true)
    expect(wrapper.text()).toContain('stale preview')
    expect(wrapper.find('[role="status"]').text()).toContain('YAML changed while previewing')
    expect(button(wrapper, 'Apply').attributes('disabled')).toBe('true')
    wrapper.unmount()
  })

  it('requires a valid update basis without non-null assertions', async () => {
    const wrapper = mount(TopologyImportDialog, { props: { open: true, topologyId: 7, initialYaml: 'yaml' } })
    await button(wrapper, 'Preview').trigger('click')
    expect(UpdateTopologyYaml).not.toHaveBeenCalled()
    expect(CreateTopologyYaml).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('base revision are required')
    wrapper.unmount()
  })

  it('keeps edited YAML through a conflict and waits for the base revision refresh', async () => {
    vi.mocked(UpdateTopologyYaml).mockRejectedValueOnce({ status: 409, message: 'conflict', data: { code: 'TOPOLOGY_REVISION_CONFLICT' } })
    const wrapper = mount(TopologyImportDialog, { props: { open: true, topologyId: 7, baseRevision: 1, initialYaml: 'initial' } })
    await edit(wrapper, 'user yaml')
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('conflict')).toHaveLength(1)
    expect(wrapper.text()).toContain('Loading the latest revision')
    expect(wrapper.text()).not.toContain('The latest revision was loaded')
    await wrapper.setProps({ conflictReloading: true })
    expect(button(wrapper, 'Preview').attributes('disabled')).toBe('true')
    await button(wrapper, 'Preview').trigger('click')
    expect(UpdateTopologyYaml).toHaveBeenCalledTimes(1)
    await wrapper.setProps({ baseRevision: 2, initialYaml: 'latest server yaml', conflictReloading: false })
    await flushPromises()
    expect(wrapper.text()).toContain('The latest revision was loaded')
    expect(wrapper.find('[role="status"]').text()).toContain('The latest revision was loaded')
    expect(readStringValue(wrapper.find('ui5-textarea').element)).toBe('user yaml')
    expect(button(wrapper, 'Preview').attributes('disabled')).toBe('false')
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    expect(UpdateTopologyYaml).toHaveBeenLastCalledWith(7, 2, 'user yaml', true)
    wrapper.unmount()
  })

  it('surfaces a conflict reload failure inside the dialog and keeps user YAML', async () => {
    vi.mocked(UpdateTopologyYaml).mockRejectedValueOnce({ status: 409, message: 'conflict', data: { code: 'TOPOLOGY_REVISION_CONFLICT' } })
    const wrapper = mount(TopologyImportDialog, { props: { open: true, topologyId: 7, baseRevision: 1, initialYaml: 'initial' } })
    await edit(wrapper, 'user yaml')
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    await wrapper.setProps({ conflictReloading: true })
    await wrapper.setProps({ conflictReloading: false, conflictError: 'This topology no longer exists (it may have been deleted). Your YAML is kept.' })
    await flushPromises()
    expect(wrapper.text()).toContain('This topology no longer exists')
    expect(wrapper.text()).not.toContain('The latest revision was loaded')
    expect(wrapper.find('[role="status"]').text()).toContain('This topology no longer exists')
    expect(readStringValue(wrapper.find('ui5-textarea').element)).toBe('user yaml')
    wrapper.unmount()
  })

  it('does not restore a response from a closed dialog after reopening', async () => {
    const pending = deferred<{ dryRun: boolean; result: TopologyPreview }>()
    vi.mocked(CreateTopologyYaml).mockReturnValueOnce(pending.promise)
    const wrapper = mount(TopologyImportDialog, { props: { open: true, initialYaml: 'old' } })
    await button(wrapper, 'Preview').trigger('click')
    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true, initialYaml: 'new' })
    pending.resolve({ dryRun: true, result: topologyPreview({ name: 'old-topology' }) })
    await flushPromises()
    expect(wrapper.text()).not.toContain('old-topology')
    expect(wrapper.find('[role="status"]').text()).toBe('')
    expect(button(wrapper, 'Apply').attributes('disabled')).toBe('true')
    wrapper.unmount()
  })

  it('rejects malformed error details instead of rendering an unchecked preview', async () => {
    vi.mocked(CreateTopologyYaml).mockRejectedValueOnce({ message: 'bad response', data: { errors: { name: 'broken', violations: 'bad' } } })
    const wrapper = mount(TopologyImportDialog, { props: { open: true, initialYaml: 'yaml' } })
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('bad response')
    expect(wrapper.text()).not.toContain('broken')
    expect(button(wrapper, 'Apply').attributes('disabled')).toBe('true')
    wrapper.unmount()
  })

  it('labels the file input and permits reselecting the same file', async () => {
    const wrapper = mount(TopologyImportDialog, { props: { open: true } })
    const input = wrapper.find('input[type="file"]')
    expect(wrapper.find('label').attributes('for')).toBe(input.attributes('id'))
    const file = new File(['yaml'], 'topology.yaml')
    const text = vi.fn().mockResolvedValue('first').mockResolvedValueOnce('first').mockResolvedValueOnce('second')
    Object.defineProperty(file, 'text', { value: text })
    Object.defineProperty(input.element, 'files', { configurable: true, value: [file] })
    await input.trigger('change')
    await flushPromises()
    await input.trigger('change')
    await flushPromises()
    expect(text).toHaveBeenCalledTimes(2)
    expect(wrapper.find('ui5-textarea').attributes('value')).toBe('second')
    expect(wrapper.find('[role="status"]').text()).toContain('Loaded topology.yaml')
    wrapper.unmount()
  })

  it('handles file read failures inline', async () => {
    const wrapper = mount(TopologyImportDialog, { props: { open: true } })
    const input = wrapper.find('input[type="file"]')
    const file = new File([], 'broken.yaml')
    Object.defineProperty(file, 'text', { value: vi.fn().mockRejectedValue(new Error('read denied')) })
    Object.defineProperty(input.element, 'files', { configurable: true, value: [file] })
    await input.trigger('change')
    await flushPromises()
    expect(wrapper.text()).toContain('Unable to read the YAML file: read denied')
    expect(wrapper.find('[role="status"]').text()).toContain('Unable to read the YAML file: read denied')
    wrapper.unmount()
  })

  it('does not overwrite manual edits with a late file read', async () => {
    const pending = deferred<string>()
    const wrapper = mount(TopologyImportDialog, { props: { open: true } })
    const input = wrapper.find('input[type="file"]')
    const file = new File([], 'slow.yaml')
    Object.defineProperty(file, 'text', { value: () => pending.promise })
    Object.defineProperty(input.element, 'files', { configurable: true, value: [file] })
    await input.trigger('change')
    await edit(wrapper, 'manual yaml')
    pending.resolve('file yaml')
    await flushPromises()
    expect(readStringValue(wrapper.find('ui5-textarea').element)).toBe('manual yaml')
    wrapper.unmount()
  })

  it('announces errors and DR rejections separately in a preview summary', async () => {
    vi.mocked(CreateTopologyYaml).mockResolvedValueOnce({ dryRun: true, result: topologyPreview({
      violations: [{ code: 'I4', message: 'detailed error' }],
      rejections: [{ code: 'STAGE_EMPTY', message: 'detailed rejection' }],
      warnings: [{ code: 'UNKNOWN_FIELD', message: 'detailed warning' }],
    }) })
    const wrapper = mount(TopologyImportDialog, { props: { open: true, initialYaml: 'yaml' } })
    expect(wrapper.find('[role="status"]').text()).toBe('')
    await button(wrapper, 'Preview').trigger('click')
    await flushPromises()
    const text = wrapper.find('[role="status"]').text()
    expect(text).toContain('1 error')
    expect(text).toContain('1 DR creation rejection')
    expect(text).toContain('1 warning')
    expect(text).not.toContain('detailed')
    wrapper.unmount()
  })
})
