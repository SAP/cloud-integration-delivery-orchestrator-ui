import { describe, expect, it } from 'vitest'
import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import StatusAnnouncement from '@/components/StatusAnnouncement.vue'
import { useStatusAnnouncement } from './useStatusAnnouncement'

const Host = defineComponent({
  components: { StatusAnnouncement },
  setup: useStatusAnnouncement,
  template: '<button @click="announce(\'Saved.\')">Announce</button><StatusAnnouncement :message="announcement" />',
})

describe('status announcements', () => {
  it('mounts an empty polite status region before an operation and does not move focus', async () => {
    const wrapper = mount(Host, { attachTo: document.body })
    const region = wrapper.find('[role="status"]')
    expect(region.text()).toBe('')
    expect(region.attributes('aria-atomic')).toBe('true')
    expect(region.attributes('aria-hidden')).toBeUndefined()
    wrapper.find('button').element.focus()
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(region.text()).toBe('Saved.')
    expect(document.activeElement).toBe(wrapper.find('button').element)
    expect(wrapper.findAll('[role="status"]')).toHaveLength(1)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('clears the text before repeating the same result', async () => {
    const wrapper = mount(Host)
    const region = wrapper.find('[role="status"]')
    const updates: string[] = []
    const observer = new MutationObserver(() => updates.push(region.text()))
    observer.observe(region.element, { subtree: true, childList: true, characterData: true })
    wrapper.vm.announce('Saved.')
    await flushPromises()
    wrapper.vm.announce('Saved.')
    await flushPromises()
    expect(updates.filter(message => message === 'Saved.')).toHaveLength(2)
    expect(updates).toContain('')
    observer.disconnect()
    wrapper.unmount()
  })

  it('cancels queued feedback when a newer operation or context takes over', async () => {
    const wrapper = mount(Host)
    wrapper.vm.announce('old')
    wrapper.vm.announce('new')
    await flushPromises()
    expect(wrapper.find('[role="status"]').text()).toBe('new')
    wrapper.vm.announce('obsolete')
    wrapper.vm.clearAnnouncement()
    await flushPromises()
    expect(wrapper.find('[role="status"]').text()).toBe('')
    let current = true
    wrapper.vm.announce('obsolete request', () => current)
    current = false
    await flushPromises()
    expect(wrapper.find('[role="status"]').text()).toBe('')
    wrapper.unmount()
  })

  it('does not restore queued text after unmounting', async () => {
    const wrapper = mount(Host)
    wrapper.vm.announce('obsolete')
    wrapper.unmount()
    await flushPromises()
    expect(wrapper.vm.announcement).toBe('')
  })
})
