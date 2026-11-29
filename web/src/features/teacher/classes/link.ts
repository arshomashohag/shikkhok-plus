/**
 * What a link into the class screen may carry in navigation state: where
 * it came from (so Back and the post-save return go there) and the class's
 * date (so the month calendar is read in the first wave, not after the
 * class). A guess only: the class screen checks it against the class.
 */
export interface ClassLinkState {
  from?: 'today'
  classDate?: string
}

export function classLinkState(from: 'today' | undefined, classDate: string): ClassLinkState {
  return { from, classDate }
}
