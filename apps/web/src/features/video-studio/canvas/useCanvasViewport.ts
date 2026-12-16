/**
 * @file 画布空间漫游与滚轮缩放 Hook
 * @description 管理无限画布视口的缩放比例与二维平移偏移：支持按住画布空白或非输入区拖拽漫游（超过位移阈值后生效，不干扰单击与素材拖放）、Ctrl/⌘ + 滚轮围绕鼠标缩放、普通滚轮平滑平移，并在组件卸载时清理全部原生监听。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  CANVAS_MIN_HEIGHT,
  CANVAS_MIN_WIDTH,
  CANVAS_STAGE_PADDING,
  clampPan,
  clampZoom,
  fitZoom,
  focusOffset,
  WHEEL_ZOOM_STEP,
  zoomAroundPoint,
  type ViewportOffset,
  type ViewportSize,
} from './canvas-zoom'
import { useElementSize } from './useElementSize'

const DRAG_THRESHOLD_PX = 5
const INTERACTIVE_SELECTOR =
  'button, a, input, textarea, select, video, [draggable="true"], .ant-image, .ant-popover, .ant-dropdown, .ant-modal, .kf-canvas-hud'

export interface CanvasViewportController {
  stageRef: RefObject<HTMLDivElement | null>
  worldRef: RefObject<HTMLDivElement | null>
  stageSize: ViewportSize
  worldSize: ViewportSize
  scale: number
  pan: ViewportOffset
  panning: boolean
  columnsWidth: number
  setScale: (next: number) => void
  fit: () => void
  panToMinimapRatio: (ratioX: number, ratioY: number) => void
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void
  onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => void
  onPointerUp: (event: React.PointerEvent<HTMLDivElement>) => void
  onFocusCapture: (event: React.FocusEvent<HTMLDivElement>) => void
  onClickCapture: (event: React.MouseEvent<HTMLDivElement>) => void
}

export function useCanvasViewport(rightOverlayInset = 0): CanvasViewportController {
  const stageRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<HTMLDivElement>(null)
  const stageSize = useElementSize(stageRef)
  const measuredWorld = useElementSize(worldRef)
  const [manualZoom, setManualZoom] = useState<number>()
  const [rawPan, setRawPan] = useState<ViewportOffset>({ x: 0, y: 0 })
  const [panning, setPanning] = useState(false)

  const scale = manualZoom ?? (stageSize.width > 0 ? fitZoom(stageSize.width) : 1)
  const columnsWidth = Math.max(
    CANVAS_MIN_WIDTH,
    Math.floor((stageSize.width - CANVAS_STAGE_PADDING) / scale),
  )
  const worldSize = useMemo<ViewportSize>(
    () => ({
      width: Math.max(columnsWidth + CANVAS_STAGE_PADDING, measuredWorld.width),
      height: Math.max(CANVAS_MIN_HEIGHT, measuredWorld.height),
    }),
    [columnsWidth, measuredWorld.width, measuredWorld.height],
  )
  const pan = useMemo(
    () => clampPan(rawPan, stageSize, worldSize, scale, rightOverlayInset),
    [rawPan, stageSize, worldSize, scale, rightOverlayInset],
  )

  const latestRef = useRef({ scale, pan, stageSize, worldSize, rightOverlayInset })
  useEffect(() => {
    latestRef.current = { scale, pan, stageSize, worldSize, rightOverlayInset }
  }, [scale, pan, stageSize, worldSize, rightOverlayInset])

  const setScale = useCallback((target: number): void => {
    const {
      scale: curScale,
      pan: curPan,
      stageSize: curStage,
      worldSize: curWorld,
      rightOverlayInset: curInset,
    } = latestRef.current
    const center = { x: curStage.width / 2, y: curStage.height / 2 }
    const next = zoomAroundPoint(curScale, target, curPan, center)
    setManualZoom(next.scale)
    setRawPan(clampPan(next.pan, curStage, curWorld, next.scale, curInset))
  }, [])

  const fit = useCallback((): void => {
    setManualZoom(undefined)
    setRawPan({ x: 0, y: 0 })
  }, [])

  const panToMinimapRatio = useCallback((ratioX: number, ratioY: number): void => {
    const {
      scale: curScale,
      stageSize: curStage,
      worldSize: curWorld,
      rightOverlayInset: curInset,
    } = latestRef.current
    const targetPan = {
      x: curStage.width / 2 - ratioX * curWorld.width * curScale,
      y: curStage.height / 2 - ratioY * curWorld.height * curScale,
    }
    setRawPan(clampPan(targetPan, curStage, curWorld, curScale, curInset))
  }, [])

  // 非被动 wheel 监听：Ctrl/⌘ + 滚轮围绕鼠标缩放；普通滚轮平移画布
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const handleWheel = (event: WheelEvent): void => {
      if (window.matchMedia('(max-width: 820px)').matches) return
      const target = event.target as HTMLElement | null
      if (target?.closest('.ant-popover, .ant-modal, .ant-select-dropdown')) return
      event.preventDefault()
      const {
        scale: curScale,
        pan: curPan,
        stageSize: curStage,
        worldSize: curWorld,
        rightOverlayInset: curInset,
      } = latestRef.current
      if (event.ctrlKey || event.metaKey) {
        const rect = el.getBoundingClientRect()
        const anchor = { x: event.clientX - rect.left, y: event.clientY - rect.top }
        const delta = event.deltaY < 0 ? WHEEL_ZOOM_STEP : -WHEEL_ZOOM_STEP
        const next = zoomAroundPoint(curScale, clampZoom(curScale + delta), curPan, anchor)
        setManualZoom(next.scale)
        setRawPan(clampPan(next.pan, curStage, curWorld, next.scale, curInset))
        return
      }
      const dx = event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX
      const dy = event.shiftKey && event.deltaX === 0 ? 0 : event.deltaY
      setRawPan(
        clampPan({ x: curPan.x - dx, y: curPan.y - dy }, curStage, curWorld, curScale, curInset),
      )
    }
    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => el.removeEventListener('wheel', handleWheel)
  }, [])

  const dragState = useRef<{
    pointerId: number
    startX: number
    startY: number
    originPan: ViewportOffset
    moved: boolean
  } | null>(null)
  const suppressNextClick = useRef(false)

  const onPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>): void => {
    if (
      window.matchMedia('(max-width: 820px)').matches ||
      (event.button !== 0 && event.button !== 1)
    )
      return
    const target = event.target as HTMLElement | null
    if (event.button === 0 && target?.closest(INTERACTIVE_SELECTOR)) return
    dragState.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originPan: latestRef.current.pan,
      moved: false,
    }
  }, [])

  const onPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragState.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return
      drag.moved = true
      suppressNextClick.current = true
      setPanning(true)
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    const {
      scale: curScale,
      stageSize: curStage,
      worldSize: curWorld,
      rightOverlayInset: curInset,
    } = latestRef.current
    setRawPan(
      clampPan(
        { x: drag.originPan.x + dx, y: drag.originPan.y + dy },
        curStage,
        curWorld,
        curScale,
        curInset,
      ),
    )
  }, [])

  const finishDrag = useCallback((event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragState.current
    if (!drag || drag.pointerId !== event.pointerId) return
    if (drag.moved && event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    dragState.current = null
    setPanning(false)
  }, [])

  const onFocusCapture = (event: React.FocusEvent<HTMLDivElement>): void => {
    const target = event.target
    if (
      window.matchMedia('(max-width: 820px)').matches ||
      !worldRef.current?.contains(target) ||
      !target.matches(':focus-visible')
    )
      return
    const bounds = event.currentTarget.getBoundingClientRect()
    const rect = target.getBoundingClientRect()
    const x = focusOffset(rect.left - bounds.left, rect.right - bounds.left, bounds.width)
    const y = focusOffset(rect.top - bounds.top, rect.bottom - bounds.top, bounds.height)
    if (x || y)
      setRawPan(
        clampPan({ x: pan.x + x, y: pan.y + y }, stageSize, worldSize, scale, rightOverlayInset),
      )
  }
  const onClickCapture = useCallback((event: React.MouseEvent<HTMLDivElement>): void => {
    if (!suppressNextClick.current) return
    suppressNextClick.current = false
    event.stopPropagation()
    event.preventDefault()
  }, [])

  return {
    stageRef,
    worldRef,
    stageSize,
    worldSize,
    scale,
    pan,
    panning,
    columnsWidth,
    setScale,
    fit,
    panToMinimapRatio,
    onPointerDown,
    onPointerMove,
    onPointerUp: finishDrag,
    onClickCapture,
    onFocusCapture,
  }
}
