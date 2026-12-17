/** Asks the app's overlay to show a meeting, from code that has no link to click. */
export const OPEN_MEETING = 'taskban:open-meeting'

export const openMeeting = (id: number) =>
  window.dispatchEvent(new CustomEvent<number>(OPEN_MEETING, { detail: id }))
