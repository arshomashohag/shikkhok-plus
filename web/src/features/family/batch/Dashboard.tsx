/**
 * A seat's dashboard used to be a second "Progress" screen. It is one
 * screen now [v2]; the old path still opens, on Progress, so a link or a
 * bookmark to it keeps working.
 */
import { Navigate } from 'react-router'
import { familyPaths, type Reader } from '../reader'
import { useSeatId } from './seat'

export function FamilyDashboard({ reader }: { reader: Reader }) {
  const seat = useSeatId()
  return <Navigate to={familyPaths.progress(reader, seat)} replace />
}
