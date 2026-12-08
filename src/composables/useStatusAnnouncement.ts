import { nextTick, onBeforeUnmount, ref } from 'vue'

// Keep the live region mounted, and clear its text before updating it so the
// same result can be announced again after a repeated operation.
export function useStatusAnnouncement() {
  const announcement = ref('')
  let sequence = 0
  let alive = true

  function clearAnnouncement() {
    sequence++
    announcement.value = ''
  }

  function announce(message: string, stillCurrent: () => boolean = () => true) {
    const request = ++sequence
    announcement.value = ''
    void nextTick(() => {
      if (alive && sequence === request && stillCurrent()) announcement.value = message
    })
  }

  onBeforeUnmount(() => { alive = false; clearAnnouncement() })
  return { announcement, announce, clearAnnouncement }
}
