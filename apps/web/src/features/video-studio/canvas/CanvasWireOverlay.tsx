/**
 * @file 画布动态端口锚定 SVG 连线覆盖层
 * @description 借鉴 Langflow 端口语义连线，实时读取四列卡片锚点 DOM 矩形并在画布本地坐标系绘制平滑的三次贝塞尔曲线：主干线连接资产 → 分段 → 双审/镜头 → 成片预览并随当前选中分段高亮；悬停某张参考图时动态点亮从该缩略图直达所有引用分镜卡的血缘连线。
 */
import type { VideoShot } from '@knowframe/shared'
import { useCallback, useEffect, useState, type RefObject } from 'react'
import { cubicWirePath, shotsUsingAsset, type Point2D } from './canvas-lineage'
import type { CanvasSegment } from './canvas-segments'

interface WireEdge {
  key: string
  d: string
  from: Point2D
  to: Point2D
  tone: 'muted' | 'active' | 'lineage'
}

interface Props {
  containerRef: RefObject<HTMLDivElement | null>
  scale: number
  segments: readonly CanvasSegment[]
  shots: readonly VideoShot[]
  activeSegmentKey?: string
  hoveredAssetId?: string
  revisionKey: string
}

export function CanvasWireOverlay({
  containerRef,
  scale,
  segments,
  shots,
  activeSegmentKey,
  hoveredAssetId,
  revisionKey,
}: Props): React.JSX.Element | null {
  const [edges, setEdges] = useState<WireEdge[]>([])

  const measure = useCallback((): void => {
    const root = containerRef.current
    if (!root || scale <= 0) return
    const rootRect = root.getBoundingClientRect()
    if (rootRect.width <= 0 || rootRect.height <= 0) return

    const rightPort = (el: Element | null): Point2D | null => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      if (r.width <= 0 && r.height <= 0) return null
      return {
        x: (r.right - rootRect.left) / scale,
        y: (r.top + r.height / 2 - rootRect.top) / scale,
      }
    }

    const leftPort = (el: Element | null): Point2D | null => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      if (r.width <= 0 && r.height <= 0) return null
      return {
        x: (r.left - rootRect.left) / scale,
        y: (r.top + r.height / 2 - rootRect.top) / scale,
      }
    }

    const next: WireEdge[] = []
    const addEdge = (
      key: string,
      from: Point2D | null,
      to: Point2D | null,
      tone: WireEdge['tone'],
    ): void => {
      if (!from || !to) return
      next.push({ key, from, to, d: cubicWirePath(from, to), tone })
    }

    const scriptOut = rightPort(root.querySelector('[data-wire-out="col1-script"]'))
    const viewsOut = rightPort(root.querySelector('[data-wire-out="col1-views"]'))
    const gateIn = leftPort(root.querySelector('[data-wire-in="col3-gate"]'))
    const gateOut = rightPort(root.querySelector('[data-wire-out="col3-gate"]'))
    const pendingOut = rightPort(root.querySelector('[data-wire-out="col3-pending"]'))
    const previewIn = leftPort(root.querySelector('[data-wire-in="col4-preview"]'))

    const dimming = Boolean(hoveredAssetId)

    segments.forEach((seg, index) => {
      const segEl = root.querySelector(`[data-segment-key="${seg.key}"]`)
      const segIn = leftPort(segEl)
      const segOut = rightPort(segEl)
      const isSelected = !dimming && seg.key === activeSegmentKey
      const tone: WireEdge['tone'] = isSelected ? 'active' : 'muted'

      addEdge(`c1-s-${seg.key}`, index === 0 ? scriptOut : (viewsOut ?? scriptOut), segIn, tone)

      const clipEl = root.querySelector(`[data-wire-in="col3-clip-${index + 1}"]`)
      const clipIn = leftPort(clipEl)
      const clipOut = rightPort(clipEl)

      if (clipIn) {
        addEdge(`c2-clip-${seg.key}`, segOut, clipIn, tone)
        addEdge(`c3-prev-${seg.key}`, clipOut, previewIn, tone)
      } else {
        addEdge(`c2-gate-${seg.key}`, segOut, gateIn, tone)
      }
    })

    // 若存在待生成卡或尚无就绪镜头卡，从双审卡/待生成卡连向第 4 列预览卡形成完整单主干闭环
    if (pendingOut) {
      addEdge('c3-pending-prev', pendingOut, previewIn, dimming ? 'muted' : 'active')
    } else if (gateOut && !root.querySelector('[data-wire-out^="col3-clip-"]')) {
      addEdge('c3-gate-prev', gateOut, previewIn, 'muted')
    }

    // 悬停某张参考图时绘制直达关联分镜卡的高亮血缘连线
    if (hoveredAssetId) {
      const assetEl = root.querySelector(`[data-asset-id="${hoveredAssetId}"]`)
      const assetPort = rightPort(assetEl) ?? rightPort(root.querySelector('[data-wire-out="col1-refs"]'))
      const hitShots = shotsUsingAsset(shots, hoveredAssetId)
      hitShots.forEach(shotIndex => {
        const shotPort = leftPort(root.querySelector(`[data-shot-index="${shotIndex}"]`))
        addEdge(`lineage-${hoveredAssetId}-${shotIndex}`, assetPort, shotPort, 'lineage')
      })
    }

    setEdges(next)
  }, [containerRef, scale, segments, shots, activeSegmentKey, hoveredAssetId])

  useEffect(() => {
    const root = containerRef.current
    if (!root) return
    let raf = window.requestAnimationFrame(measure)
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(raf)
      raf = window.requestAnimationFrame(measure)
    })
    observer.observe(root)
    Array.from(root.children).forEach(child => observer.observe(child))
    return () => {
      window.cancelAnimationFrame(raf)
      observer.disconnect()
    }
  }, [containerRef, measure, revisionKey])

  if (edges.length === 0) return null

  return (
    <svg className="kf-canvas-wire-overlay" aria-hidden="true">
      {edges.map(edge => (
        <g key={edge.key} className={`kf-wire-edge kf-wire-edge--${edge.tone}`}>
          <path d={edge.d} />
          <circle cx={edge.from.x} cy={edge.from.y} r={edge.tone === 'lineage' ? 4 : 3} />
          <circle cx={edge.to.x} cy={edge.to.y} r={edge.tone === 'lineage' ? 4 : 3} />
        </g>
      ))}
    </svg>
  )
}
