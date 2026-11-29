/** Students & notices area: Students tab, Notices tab, Fees tab, Dues reminders. */
import { lazyComponent, lazyScreen } from '../../../core/lazy'
import type { BatchTabProps, TeacherRoute } from '../area'
import './students.css'

export const StudentsTab = lazyComponent<BatchTabProps, typeof import('./StudentsTab')>(
  () => import('./StudentsTab'),
  'StudentsTab',
)
export const NoticesTab = lazyComponent<BatchTabProps, typeof import('./NoticesTab')>(
  () => import('./NoticesTab'),
  'NoticesTab',
)

/** The batch's Fees tab: this month's figures, each seat, and the extra fees. */
export const FeesTab = lazyComponent<BatchTabProps, typeof import('./FeesTab')>(
  () => import('./FeesTab'),
  'FeesTab',
)

export const studentsRoutes: TeacherRoute[] = [
  // T8's quick-add is merged into the one add form; old links redirect there.
  {
    path: '/batches/:batchId/students/new',
    element: lazyScreen(() => import('../people/NewStudent'), 'StudentAddRedirect'),
  },
]
