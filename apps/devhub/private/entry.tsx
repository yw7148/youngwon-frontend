import { createRoot } from 'react-dom/client'
import { Conversation } from './Workroom'
import { Summary } from './Summary'
import css from './private.css?inline'

export function mount(element: HTMLElement, token: string, logout: () => void) {
  const root = createRoot(element)
  root.render(
    <div className="private-workroom">
      <style>{css}</style>
      <h2>비서 작업실</h2>
      <Conversation token={token} logout={logout} />
      <Summary token={token} logout={logout} />
    </div>,
  )
  return () => queueMicrotask(() => root.unmount())
}
