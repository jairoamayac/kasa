import { router } from 'expo-router'
import { requestScan, ScanMode } from '@/lib/scan-bus'

/** Opens the shared camera scanner and resolves with the scanned text (or null if cancelled). */
export function scan(mode: ScanMode): Promise<string | null> {
  const p = requestScan()
  router.push({ pathname: '/scanner', params: { mode } })
  return p
}
