/**
 * @file 画布可折叠同步迷你时间轴
 * @description 按时长展示分段、视频参考和字幕，提供快捷定位、双击或 F2 修改字幕，以及独立于轨道展开状态的缩放工具栏。
 */
import { useCanvasSurface } from './canvas-surface'
import { DownOutlined, UpOutlined } from '@ant-design/icons'
import type { VideoClip } from '@knowframe/shared'
import { Button, Input, Tag, Tooltip } from 'antd'
import { useState } from 'react'
import {
  formatClock,
  segmentRequestSeconds,
  type CanvasSegment,
  type CanvasShot,
} from './canvas-segments'
import { segmentClipState, type SegmentClipState } from './canvas-timeline'

const STATE_TAGS: Record<SegmentClipState, { color: string; text: (sec: number) => string }> = {
  ready: { color: 'green', text: () => '素材已就绪' },
  running: { color: 'orange', text: () => '生成中' },
  pending: { color: 'blue', text: sec => `待生成 ${sec}s` },
}

interface CanvasTimelineProps {
  segments: readonly CanvasSegment[]
  clips: readonly VideoClip[]
  tools: React.ReactNode
  durationSec: number
  activeKey?: string
  activeSec?: number
  clipAudio: boolean
  editBlockedReason?: string
  savingCaption?: boolean
  onSelect: (key: string, startSec?: number) => void
  onSaveCaption?: (shotIndex: number, caption: string) => Promise<boolean>
}

export function CanvasTimeline({
  segments,
  clips,
  durationSec,
  tools,
  activeKey,
  activeSec,
  clipAudio,
  editBlockedReason,
  savingCaption,
  onSelect,
  onSaveCaption,
}: CanvasTimelineProps): React.JSX.Element {
  const canvas = useCanvasSurface()
  const [collapsed, setCollapsed] = useState(false)
  const [editingShot, setEditingShot] = useState<{ index: number; value: string }>()
  const active = segments.find(segment => segment.key === activeKey)
  const shots: Array<{ segmentKey: string; shot: CanvasShot }> = segments.flatMap(segment =>
    segment.shots.map(shot => ({ segmentKey: segment.key, shot })),
  )
  const captionCount = shots.filter(item => item.shot.caption).length
  const currentClock = activeSec ?? active?.startSec ?? 0

  const commitCaption = async (): Promise<void> => {
    if (!editingShot) return
    const target = shots.find(item => item.shot.index === editingShot.index)?.shot
    const trimmed = editingShot.value.trim()
    setEditingShot(undefined)
    if (!target || !onSaveCaption || trimmed === target.caption.trim()) return
    await onSaveCaption(target.index, trimmed)
  }

  return (
    <footer className={'kf-canvas-timeline' + (collapsed ? ' kf-canvas-timeline--collapsed' : '')}>
      <div className="kf-canvas-timeline__head">
        <span className="kf-canvas-timeline__title">同步迷你时间轴</span>
        <span className="kf-canvas-meta">
          {formatClock(currentClock)} / {formatClock(durationSec)}
        </span>
        <span className="kf-canvas-meta kf-canvas-timeline__summary">
          {segments.length} 段 · 原声{clipAudio ? '开启' : '关闭'} · 字幕 {captionCount} 条
          {!collapsed && !editBlockedReason && onSaveCaption ? '（双击字幕可快改）' : ''}
        </span>
        <span className="kf-canvas-bar__spacer" />
        {tools}
        <Button
          type="text"
          size="small"
          icon={collapsed ? <UpOutlined /> : <DownOutlined />}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(prev => !prev)}
        >
          {collapsed ? '展开时间轴' : '收起'}
        </Button>
      </div>
      {!collapsed &&
        (segments.length === 0 ? (
          <div className="kf-canvas-meta">还没有分镜，完成脚本后在这里查看时间轴。</div>
        ) : (
          <div className="kf-canvas-timeline__rows">
            <div style={{ minWidth: Math.max(segments.length * 225, shots.length * 120) }}>
              <div className="kf-canvas-timeline__track">
                <span className="kf-canvas-track-label">分段</span>
                {segments.map(segment => {
                  const seconds = segment.endSec - segment.startSec
                  const tag = STATE_TAGS[segmentClipState(segment, clips)]
                  const range = segment.shots.map(shot => `S${shot.index + 1}`).join(' + ')
                  return (
                    <button
                      key={segment.key}
                      type="button"
                      className="kf-canvas-timeline__segment"
                      aria-pressed={segment.key === activeKey}
                      style={{ flexGrow: Math.max(seconds, 1) }}
                      onClick={() => onSelect(segment.key, segment.startSec)}
                    >
                      <span>
                        {segment.label} · {formatClock(segment.startSec)}–
                        {formatClock(segment.endSec)} ({range})
                      </span>
                      <Tag variant="filled" color={tag.color} style={{ marginInlineEnd: 0 }}>
                        {tag.text(segmentRequestSeconds(segment))}
                      </Tag>
                    </button>
                  )
                })}
              </div>
              {canvas && canvas.bindings.size > 0 && (
                <div className="kf-canvas-timeline__track">
                  <span className="kf-canvas-track-label">参考</span>
                  {segments.map(s => {
                    const binding = canvas.bindings.get(s.key)
                    return (
                      <button
                        type="button"
                        key={s.key}
                        className="kf-canvas-timeline__segment kf-canvas-reference-track"
                        data-linked={!!binding}
                        style={{ flexGrow: Math.max(s.endSec - s.startSec, 1) }}
                        title={binding?.title}
                        onClick={() => {
                          onSelect(s.key, s.startSec)
                          canvas.configure(s)
                        }}
                      >
                        <span>
                          {s.label} ·{' '}
                          {binding
                            ? binding.title +
                              ' ' +
                              binding.range.map(formatClock).join('–') +
                              ' ' +
                              binding.dimensions.join('、')
                            : '添加视频参考'}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
              <div className="kf-canvas-timeline__captions">
                <span className="kf-canvas-track-label">字幕</span>
                {shots.map(({ segmentKey, shot }) => {
                  const isEditing = editingShot?.index === shot.index
                  const selected =
                    activeSec !== undefined
                      ? activeSec >= shot.startSec && activeSec < shot.endSec
                      : segmentKey === activeKey
                  if (isEditing) {
                    return (
                      <div
                        key={shot.index}
                        className="kf-canvas-timeline__caption kf-canvas-timeline__caption--editing"
                        style={{ flexGrow: Math.max(shot.endSec - shot.startSec, 1) }}
                      >
                        <Input
                          autoFocus
                          size="small"
                          disabled={savingCaption}
                          aria-label={`快速修改镜头 S${shot.index + 1} 字幕`}
                          value={editingShot.value}
                          onChange={e =>
                            setEditingShot({ index: shot.index, value: e.target.value })
                          }
                          onBlur={() => void commitCaption()}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              void commitCaption()
                            } else if (e.key === 'Escape') {
                              e.preventDefault()
                              setEditingShot(undefined)
                            }
                          }}
                        />
                      </div>
                    )
                  }
                  return (
                    <Tooltip
                      key={shot.index}
                      title={
                        editBlockedReason
                          ? `S${shot.index + 1}: ${shot.caption || '（无字幕）'}`
                          : `单击预览此刻字幕，双击或按 F2 修改`
                      }
                    >
                      <button
                        type="button"
                        aria-pressed={selected}
                        className={
                          'kf-canvas-timeline__caption' +
                          (selected ? ' kf-canvas-timeline__caption--active' : '')
                        }
                        style={{ flexGrow: Math.max(shot.endSec - shot.startSec, 1) }}
                        onClick={() => onSelect(segmentKey, shot.startSec)}
                        onKeyDown={event => {
                          if (event.key === 'F2' && !editBlockedReason && onSaveCaption) {
                            event.preventDefault()
                            setEditingShot({ index: shot.index, value: shot.caption })
                          }
                        }}
                        onDoubleClick={() => {
                          if (editBlockedReason || !onSaveCaption) return
                          setEditingShot({ index: shot.index, value: shot.caption })
                        }}
                      >
                        S{shot.index + 1}: {shot.caption || '（无字幕）'}
                      </button>
                    </Tooltip>
                  )
                })}
              </div>
            </div>
          </div>
        ))}
    </footer>
  )
}
