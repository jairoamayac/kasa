import * as Notifications from 'expo-notifications'

let ready = false

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})

export async function ensureNotifications(): Promise<boolean> {
  if (ready) return true
  try {
    const current = await Notifications.getPermissionsAsync()
    const status = current.granted ? current : await Notifications.requestPermissionsAsync()
    ready = status.granted
  } catch {
    ready = false
  }
  return ready
}

export async function notify(title: string, body: string) {
  if (!(await ensureNotifications())) return
  await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: null })
}
