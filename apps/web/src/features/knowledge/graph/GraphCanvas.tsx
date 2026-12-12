/**
 * @file 知识图谱视口
 * @description 按需挂载 G6 与动效层，提供入场重播和按创建时间回放。绘制、高亮和键盘巡览共享当前帧的网络。
 */
import {
  AimOutlined,
  BorderOutlined,
  HistoryOutlined,
  MinusOutlined,
  PlusOutlined,
  PlayCircleOutlined,
} from '@ant-design/icons'
import { Button, Result, Spin, Tooltip } from 'antd'
import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from 'react'
import type { Surface } from './g6-surface'
import type { Network } from './graph-model'
import type { GraphPreferences } from './graph-preferences'
import { useGraphMotion } from './useGraphMotion'
import { useGraphTimeline } from './useGraphTimeline'
import './graph-motion.css'

interface Props {
  graph: Network
  prefs: GraphPreferences
  selected?: string
  onSelect: (id?: string) => void
  onOpen: (id: string) => void
}
export function GraphCanvas({
  graph: source,
  prefs,
  selected,
  onSelect,
  onOpen,
}: Props): React.JSX.Element {
  const container = useRef<HTMLDivElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const motion = useGraphMotion(prefs.motion)
  const surface = useRef<Surface | undefined>(undefined)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const { graph, total, visible, playing, toggle } = useGraphTimeline(
    source,
    motion && status === 'ready',
  )
  const timelineLabel = playing ? '停止时间回放' : '按创建时间播放'
  const [retry, setRetry] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [hover, setHover] = useState<string>()
  const active = [hover, selected].find(id => id && graph.byId.has(id))
  const select = useEffectEvent((id?: string) => onSelect(id))
  const open = useEffectEvent((id: string) => onOpen(id))
  const refresh = (mode?: 'reset' | 'replay'): void => {
    const box = container.current
    if (!box?.clientWidth || !box.clientHeight) return
    surface.current?.update(
      { network: graph, prefs, width: box.clientWidth, height: box.clientHeight, motion },
      mode,
    )
  }
  const redraw = useEffectEvent(refresh)
  const mark = useEffectEvent(() => surface.current?.highlight(active, !!selected && !hover))
  useEffect(() => {
    const box = container.current
    const signals = layer.current
    if (!box || !signals) return
    let stopped = false
    let frame = 0
    const resize = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => redraw())
    })
    const fail = (): void => {
      if (!stopped) setStatus('error')
    }
    void import('./g6-surface')
      .then(({ createSurface }) => {
        if (stopped) return
        surface.current = createSurface(box, signals, {
          select,
          open,
          hover: setHover,
          zoom: setZoom,
          fail,
          ready: () => setStatus('ready'),
        })
        mark()
        resize.observe(box)
      })
      .catch(fail)
    return () => {
      stopped = true
      cancelAnimationFrame(frame)
      resize.disconnect()
      surface.current?.destroy()
      surface.current = undefined
    }
  }, [retry])
  useEffect(() => {
    redraw()
  }, [graph, prefs, motion])
  useEffect(() => {
    mark()
  }, [active, selected, hover])

  function handleKey(e: KeyboardEvent<HTMLDivElement>): void {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (active) onSelect(active)
    } else if (e.key === '+' || e.key === '=' || e.key === '-') {
      e.preventDefault()
      surface.current?.zoom(e.key === '-' ? 0.8 : 1.25)
    } else if (e.key.startsWith('Arrow')) {
      e.preventDefault()
      const index = graph.nodes.findIndex(n => n.id === active)
      const direction = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1
      const start = index === -1 && direction === -1 ? 0 : index
      setHover(graph.nodes[(start + direction + graph.nodes.length) % graph.nodes.length]?.id)
    }
  }
  return (
    <>
      <div
        className="kg-surface"
        ref={container}
        tabIndex={0}
        role="group"
        aria-label="知识图谱。方向键逐个浏览，回车查看关联，加减键缩放。"
        onKeyDown={handleKey}
        onPointerLeave={() => setHover(undefined)}
        onBlur={() => setHover(undefined)}
      />
      <div className="kg-signals" ref={layer} aria-hidden="true" hidden={!motion} />
      {status === 'loading' && (
        <div className="kg-loading">
          <Spin size="large" aria-label="正在绘制图谱" />
        </div>
      )}
      {status === 'error' && (
        <div className="kg-loading">
          <Result
            status="warning"
            title="图谱未能绘制"
            extra={
              <Button
                onClick={() => {
                  setStatus('loading')
                  setRetry(i => i + 1)
                }}
              >
                重新加载
              </Button>
            }
          />
        </div>
      )}
      <div className="kg-zoom">
        <Button
          size="small"
          type="text"
          aria-label="缩小"
          icon={<MinusOutlined />}
          disabled={zoom <= 0.301}
          onClick={() => surface.current?.zoom(0.8)}
        />
        <span>{Math.round(zoom * 100)}%</span>
        <Button
          size="small"
          type="text"
          aria-label="放大"
          icon={<PlusOutlined />}
          disabled={zoom >= 3.999}
          onClick={() => surface.current?.zoom(1.25)}
        />
        <Tooltip title="还原布局">
          <Button
            size="small"
            type="text"
            aria-label="还原布局"
            icon={<AimOutlined />}
            onClick={() => refresh('reset')}
          />
        </Tooltip>
        {motion && (
          <Tooltip title="重播入场动画">
            <Button
              type="text"
              size="small"
              aria-label="重播入场动画"
              icon={<PlayCircleOutlined />}
              disabled={status !== 'ready' || playing}
              onClick={() => refresh('replay')}
            />
          </Tooltip>
        )}
        {motion && total > 1 && (
          <Tooltip title={timelineLabel}>
            <Button
              type={playing ? 'primary' : 'text'}
              size="small"
              aria-label={timelineLabel}
              icon={playing ? <BorderOutlined /> : <HistoryOutlined />}
              disabled={status !== 'ready'}
              onClick={toggle}
            />
          </Tooltip>
        )}
        {playing && (
          <span aria-label="已显示条目数">
            {visible}/{total}
          </span>
        )}
      </div>
      <div className="kg-hover" role="status">
        {hover && graph.byId.get(hover)?.label}
      </div>
    </>
  )
}
