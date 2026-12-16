/**
 * @file 视频参考区间预览
 * @description 使用当前分析记录的原片浏览选区，修改起止时同步定位播放器，不裁剪或上传媒体。
 */
import { Button, Flex, InputNumber, Slider } from 'antd'
import { useRef, useState } from 'react'
import { formatClock } from './canvas-segments'
import type { VideoBinding } from './video-binding'

interface Props {
  url?: string | null
  duration: number
  target: number
  range: VideoBinding['range']
  onChange: (range: VideoBinding['range']) => void
}
export function ReferenceRange({
  url,
  duration,
  target,
  range,
  onChange,
}: Props): React.JSX.Element {
  const ref = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)
  const [from, to] = range
  const update = (start: number, end: number): void => {
    if (start >= end || start < 0 || end > duration) return
    if (ref.current) {
      ref.current.pause()
      ref.current.currentTime = start
    }
    onChange([start, end])
  }
  return (
    <>
      <div className="kf-reference-preview">
        {url && !failed ? (
          <video
            ref={ref}
            controls
            playsInline
            preload="metadata"
            src={url}
            onError={() => setFailed(true)}
            onLoadedMetadata={e => {
              e.currentTarget.currentTime = from
            }}
            onPlay={e => {
              const el = e.currentTarget
              if (el.currentTime >= to || el.currentTime < from) el.currentTime = from
            }}
            onTimeUpdate={e => {
              const el = e.currentTarget
              if (el.currentTime >= to && !el.paused) el.pause()
            }}
          />
        ) : (
          '原片暂时无法预览，仍可使用已有分析'
        )}
      </div>
      <Flex justify="space-between" wrap gap={8}>
        <b>截取片段</b>
        <span>
          已选 {Number((to - from).toFixed(2))} 秒 目标 {target} 秒
        </span>
      </Flex>
      <Slider
        range={{ draggableTrack: true }}
        min={0}
        max={duration}
        step={0.1}
        value={range}
        tooltip={{ formatter: value => value + ' 秒' }}
        onChange={([a, b]: number[]) => {
          if (a !== undefined && b !== undefined) update(a, b)
        }}
      />
      <Flex justify="space-between">
        <span>00:00</span>
        <span>{formatClock(duration)}</span>
      </Flex>
      <Flex align="center" gap={8} wrap>
        起点
        <InputNumber
          aria-label="参考起点秒数"
          min={0}
          max={to}
          step={0.1}
          value={from}
          onChange={v => {
            if (v !== null) update(v, to)
          }}
        />
        终点
        <InputNumber
          aria-label="参考终点秒数"
          min={from}
          max={duration}
          step={0.1}
          value={to}
          onChange={v => {
            if (v !== null) update(from, v)
          }}
        />
        <Button type="link" onClick={() => update(0, Math.min(duration, target))}>
          重置区间
        </Button>
      </Flex>
    </>
  )
}
