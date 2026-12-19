import { useLayoutEffect, useRef } from 'react'
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import { ArrowUpRight, X } from 'lucide-react'
import { MapModels } from './MapModels'
import { nodes } from './topology'
import type { NodeId } from './topology'
import type { TracePlan } from './scenarios'

export function DeviceDialog({ id, plan, step, close }: {
  id: NodeId
  plan: TracePlan | null
  step: number
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const backdrop = useRef(false)
  const node = nodes[id]
  const index = plan?.route.lastIndexOf(id, step) ?? -1
  const rival = plan?.secondEntrant === id
  const from = index > 0 ? plan?.route[index - 1] : undefined
  const to = index >= 0 ? plan?.route[index + 1] : rival ? plan?.route[1] : undefined
  const returning = plan && step === plan.route.length && index >= 0
  const action = returning && index === 0 ? plan?.explanation.response
    : index >= 0 ? plan?.explanation[id] : rival ? plan?.explanation[plan.route[0]] : undefined
  const previous = returning ? to : from
  const next = returning ? from : to

  useLayoutEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  function outside(event: PointerEvent | MouseEvent) {
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
    return event.target === event.currentTarget &&
      (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom)
  }

  function keepFocus(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return
    const controls = event.currentTarget.querySelectorAll<HTMLElement>('button, a[href]')
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (document.activeElement !== (event.shiftKey ? first : last)) return
    event.preventDefault()
    const destination = event.shiftKey ? last : first
    destination?.focus()
  }

  function dismiss() {
    if (!dialog.current?.open) return
    dialog.current.close()
    close()
  }

  return <dialog ref={dialog} id="map-device-dialog" className="map-device-dialog" aria-labelledby="map-device-title"
    onCancel={event => { event.preventDefault(); dismiss() }} onKeyDown={keepFocus}
    onPointerDown={event => { backdrop.current = outside(event) }}
    onClick={event => { if (backdrop.current && outside(event)) dismiss() }}>
    <header>
      <svg width="44" height="40" viewBox="-30 -29 60 50" aria-hidden="true"><MapModels art={node.art} /></svg>
      <div><small>{node.layer}</small><h2 id="map-device-title">{node.name}</h2></div>
      <button type="button" aria-label="역할 설명 닫기" onClick={dismiss}><X size={19} aria-hidden="true" /></button>
    </header>
    <p className="map-device-role">{node.role}</p>
    {action && <section aria-label="이 요청에서 한 일">
      <h3>이 요청에서 한 일</h3>
      <p>{action}</p>
      <dl>
        {previous && <><dt>이전 연결</dt><dd>{nodes[previous].name}{index === 1 && !returning && plan?.secondEntrant ? ` · ${nodes[plan.secondEntrant].name}` : ''}</dd></>}
        {next && <><dt>다음 연결</dt><dd>{nodes[next].name}</dd></>}
      </dl>
      {rival && step >= 2 && <p>잠금을 얻지 못해 이 시도를 종료합니다.</p>}
    </section>}
    {'about' in node && <p className="map-device-note">{node.about}</p>}
    {'source' in node && <a href={node.source}>공개 자료 <ArrowUpRight size={14} aria-hidden="true" /></a>}
  </dialog>
}
