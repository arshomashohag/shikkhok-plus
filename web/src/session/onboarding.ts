/**
 * Sign-up's last step, after the account exists: the optional address.
 *
 * The address is asked for only once the code is confirmed and the
 * account created, so a number that already had an account never sees
 * it (owner decision 2026-11-29). By then the person is signed in, so
 * the step is a gate `App` shows before anything else, like the
 * choose-username gate, until it is finished or skipped.
 *
 * The mark lives in `sessionStorage`: this tab only, kept across a
 * reload, gone with the tab. It holds no data, only that the step is
 * due. Storage refused (private mode) keeps it for this page only.
 */
import { useSyncExternalStore } from 'react'

const KEY = 'sp.signup.address'
const listeners = new Set<() => void>()
/** Kept here too, for when storage is refused. */
let inMemory = false

function read(): boolean {
  try {
    return window.sessionStorage.getItem(KEY) === '1'
  } catch {
    return inMemory
  }
}

function write(due: boolean): void {
  inMemory = due
  try {
    if (due) window.sessionStorage.setItem(KEY, '1')
    else window.sessionStorage.removeItem(KEY)
  } catch {
    // This page only.
  }
  for (const l of listeners) l()
}

/** Called by sign-up just before it signs a brand-new account in. */
export function markAddressStepDue(): void {
  write(true)
}

/** Finished or skipped: the app opens. Also called on sign-out. */
export function clearAddressStep(): void {
  write(false)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Whether the address step is due in this tab. */
export function useAddressStepDue(): boolean {
  return useSyncExternalStore(subscribe, read, () => false)
}
