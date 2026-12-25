/**
 * Ask the app shell to open the "Connect via SSH" dialog. With a target it
 * starts connecting to that host straight away.
 *
 * The dialog is owned by the shell (it is also opened from the File menu),
 * so pickers deep in the tree raise an event instead of threading a
 * callback through every layer.
 */
export const OPEN_REMOTE_EVENT = 'sandwalk:open-remote'

export type OpenRemoteDetail = {
  sshTarget?: string | null
  /** Chat to continue on the machine once it is connected. */
  continueSessionId?: string | null
}

export function requestOpenRemote(
  sshTarget?: string | null,
  continueSessionId?: string | null
) {
  window.dispatchEvent(
    new CustomEvent<OpenRemoteDetail>(OPEN_REMOTE_EVENT, {
      detail: {
        sshTarget: sshTarget ?? null,
        continueSessionId: continueSessionId ?? null
      }
    })
  )
}
