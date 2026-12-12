import { createRoot } from 'react-dom/client'
import { Conversation } from './Workroom'
import css from './private.css?inline'

export function mount(element: HTMLElement, token: string, logout: () => void) {
  const root = createRoot(element)
  root.render(
    <div className="private-workroom">
      <style>{css}</style>
      <Conversation token={token} logout={logout} />
    </div>,
  )
  return () => queueMicrotask(() => root.unmount())
}
