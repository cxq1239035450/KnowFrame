/**
 * @file 悬浮检视器拖拽与停靠状态 Hook
 * @description 管理无限画布悬浮面板的左右停靠侧切换、指针捕获自由拖拽（限制在宿主视口安全边距内）、双击复位、手柄方向键 15px 微调以及无障碍 aria-live 播报。
 */
import { type RefObject, useRef, useState } from 'react'

export const INSPECTOR_HEADER_CONTROLS =
  'button:not(.kf-canvas-inspector__grip), .ant-segmented, .ant-tag'
const DRAG_THRESHOLD_PX = 4
const KEYBOARD_STEP_PX = 15

interface DragBounds {
  pointerId: number
  startX: number
  startY: number
  originX: number
  originY: number
  minX: number
  maxX: number
  minY: number
  maxY: number
  moved: boolean
}

export interface FloatingInspectorState {
  side: 'right' | 'left'
  offset: { x: number; y: number }
  dragging: boolean
  liveAnnouncement: string
  onHeaderPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void
  onHeaderPointerMove: (event: React.PointerEvent<HTMLDivElement>) => void
  clearDrag: () => void
  onHeaderDoubleClick: (event: React.MouseEvent<HTMLDivElement>) => void
  flipSide: () => void
  onGripKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void
}

export function useFloatingInspector(
  asideRef: RefObject<HTMLElement | null>,
): FloatingInspectorState {
  const [side, setSide] = useState<'right' | 'left'>('right')
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [liveAnnouncement, setLiveAnnouncement] = useState('')
  const dragRef = useRef<DragBounds | null>(null)
  const suppressGripClick = useRef(false)

  const measureBounds = (currentOffset: {
    x: number
    y: number
  }): Omit<
    DragBounds,
    'pointerId' | 'startX' | 'startY' | 'originX' | 'originY' | 'moved'
  > | null => {
    const panel = asideRef.current
    const host = panel?.parentElement
    if (!panel || !host) return null
    const panelRect = panel.getBoundingClientRect()
    const hostRect = host.getBoundingClientRect()
    const margin = 8
    return {
      minX: currentOffset.x - Math.max(0, panelRect.left - hostRect.left - margin),
      maxX: currentOffset.x + Math.max(0, hostRect.right - margin - panelRect.right),
      minY: currentOffset.y - Math.max(0, panelRect.top - hostRect.top - margin),
      maxY: currentOffset.y + Math.max(0, hostRect.bottom - margin - panelRect.bottom),
    }
  }

  const onHeaderPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    const targetEl = event.target as HTMLElement | null
    if (targetEl?.closest(INSPECTOR_HEADER_CONTROLS)) return
    const bounds = measureBounds(offset)
    if (!bounds) return
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
      moved: false,
      ...bounds,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onHeaderPointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return
      drag.moved = true
      suppressGripClick.current = true
      setDragging(true)
    }
    setOffset({
      x: Math.round(Math.min(drag.maxX, Math.max(drag.minX, drag.originX + dx))),
      y: Math.round(Math.min(drag.maxY, Math.max(drag.minY, drag.originY + dy))),
    })
  }

  const clearDrag = (): void => {
    if (dragRef.current?.moved) setLiveAnnouncement('检视器悬浮位置已更新')
    dragRef.current = null
    setDragging(false)
  }

  const onHeaderDoubleClick = (event: React.MouseEvent<HTMLDivElement>): void => {
    const targetEl = event.target as HTMLElement | null
    if (targetEl?.closest(INSPECTOR_HEADER_CONTROLS)) return
    setOffset({ x: 0, y: 0 })
  }

  const flipSide = (): void => {
    if (suppressGripClick.current) {
      suppressGripClick.current = false
      return
    }
    const nextSide = side === 'right' ? 'left' : 'right'
    setSide(nextSide)
    setOffset({ x: 0, y: 0 })
    setLiveAnnouncement(nextSide === 'left' ? '检视器已停靠到左侧' : '检视器已停靠到右侧')
  }

  const onGripKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>): void => {
    const deltas: Record<string, [number, number]> = {
      ArrowLeft: [-KEYBOARD_STEP_PX, 0],
      ArrowRight: [KEYBOARD_STEP_PX, 0],
      ArrowUp: [0, -KEYBOARD_STEP_PX],
      ArrowDown: [0, KEYBOARD_STEP_PX],
    }
    const delta = deltas[event.key]
    if (!delta) return
    event.preventDefault()
    const bounds = measureBounds(offset)
    if (!bounds) return
    setOffset({
      x: Math.round(Math.min(bounds.maxX, Math.max(bounds.minX, offset.x + delta[0]))),
      y: Math.round(Math.min(bounds.maxY, Math.max(bounds.minY, offset.y + delta[1]))),
    })
    setLiveAnnouncement('检视器位置已微调')
  }

  return {
    side,
    offset,
    dragging,
    liveAnnouncement,
    onHeaderPointerDown,
    onHeaderPointerMove,
    clearDrag,
    onHeaderDoubleClick,
    flipSide,
    onGripKeyDown,
  }
}
