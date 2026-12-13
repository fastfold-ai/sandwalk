import { createContext, useContext, useState } from 'react'

const ROW_ENTER = 'fade-in slide-in-from-bottom-1 animate-in duration-150'

/**
 * Whether a row mounting right now is new at the end of the chat. History
 * (opening a chat, switching back, older rows loaded above) must appear in
 * place; replaying the entrance on 16 rows per switch reads as lag.
 */
export const ChatRowEnterContext = createContext<{ current: boolean }>({
  current: true
})

/** Entrance classes, decided once when the row mounts. */
export function useRowEnterClass(): string {
  const enter = useContext(ChatRowEnterContext)
  const [className] = useState(() => (enter.current ? ROW_ENTER : ''))
  return className
}
