import { createRoot } from 'react-dom/client'
import type { WorkroomContinuation } from '../src/workroom-session'
import { Conversation } from './Workroom'
import { readScrumPosition } from './Scrum'
import css from './private.css?inline'

export function mount(element: HTMLElement, token: string, logout: () => void, continuation?: WorkroomContinuation) {
  const root = createRoot(element)
  const access = continuation?.access ?? { getToken: () => token, rejected: logout }
  root.render(
    <div className="private-workroom">
      <style>{css}</style>
      <Conversation access={access} logout={logout} position={continuation?.position} switchAccount={continuation?.switchAccount} />
    </div>,
  )
  return Object.assign(() => queueMicrotask(() => root.unmount()), {
    readPosition: () => readScrumPosition(element),
  })
}
