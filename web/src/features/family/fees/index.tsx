/**
 * The family Fees tab, for both lenses at `/fees` (shell/nav.ts
 * `FAMILY_FEES`). Loads on first use.
 */
import { lazyComponent } from '../../../core/lazy'
import type { Reader } from '../reader'

export const FeesTab = lazyComponent<{ reader: Reader }, typeof import('./FeesScreen')>(
  () => import('./FeesScreen'),
  'FeesScreen',
)
