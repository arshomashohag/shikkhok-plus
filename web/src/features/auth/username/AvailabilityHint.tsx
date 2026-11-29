/**
 * The availability hint under a username field: text, never colour
 * alone, in a `role="status"` region present from Idle, so the region
 * exists before its text changes [functional-spec § 7]. Whether a real
 * screen reader announces the change is not verified, and not claimed.
 *
 * It no longer stands in for the field's rule line: the rule stays in
 * sight while the hint speaks, because the rule matters exactly when a
 * name is refused [audit A6] [Auth-Username-M].
 */
import { useT } from '../../../i18n/i18n'
import { availabilityText, type Availability } from './availability'

export function AvailabilityHint({ id, state }: { id: string; state: Availability }) {
  const { t, message } = useT()
  const text = availabilityText(state, t, message)
  const answered = state.kind === 'answered' ? state.status : state.kind
  return (
    <span id={id} className="help" role="status" data-availability={answered}>
      {text ?? ''}
    </span>
  )
}
