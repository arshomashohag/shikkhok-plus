/**
 * The number of payments waiting for this teacher to verify, read once by
 * the shell and shared with the screens that show it (the Money tab strip),
 * so one navigation makes one request. Null while unknown or when the
 * count failed to load -- it is a convenience and never blocks a screen.
 */
import { createContext, useContext } from 'react'

export const VerifyCountContext = createContext<number | null>(null)

export function useVerifyCountValue(): number | null {
  return useContext(VerifyCountContext)
}
