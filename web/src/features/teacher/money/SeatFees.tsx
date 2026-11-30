/**
 * The seat's fee history is now the Fee history tab of the one seat
 * screen (`Seat.tsx`), and the month strip lives in `MonthStrip.tsx`.
 * The strip is re-exported here so the family's fees screen keeps its
 * import without pulling the teacher's seat screen into its bundle.
 */
export { MonthStrip } from './MonthStrip'
