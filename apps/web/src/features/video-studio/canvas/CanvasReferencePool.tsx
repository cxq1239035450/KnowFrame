/**
 * @file 视频参考列表
 * @description 从资产列查看各段关联的已分析视频，添加时默认指向当前分段。
 */
import { PlusOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useCanvasSurface } from './canvas-surface'
import { formatClock, type CanvasSegment } from './canvas-segments'
import './video-reference.css'

export function CanvasReferencePool({
  segments,
  active,
}: {
  segments: CanvasSegment[]
  active?: CanvasSegment
}): React.JSX.Element | null {
  const canvas = useCanvasSurface()
  if (!canvas) return null
  return (
    <div className="kf-canvas-card kf-reference-pool">
      <div className="kf-canvas-card__head">
        <span className="kf-canvas-card__title">
          视频参考 <span className="kf-canvas-meta">{canvas.bindings.size}</span>
        </span>
        <Button
          type="link"
          size="small"
          icon={<PlusOutlined />}
          disabled={!active}
          onClick={() => active && canvas.configure(active)}
        >
          添加视频
        </Button>
      </div>
      {segments.map(segment => {
        const bound = canvas.bindings.get(segment.key)
        if (!bound) return null
        return (
          <button
            key={segment.key}
            type="button"
            className="kf-reference-record"
            onClick={() => canvas.configure(segment)}
          >
            <b title={bound.title}>
              {segment.label} · {bound.title}
            </b>
            <span>{bound.range.map(formatClock).join('–')} · 仅分析参考</span>
          </button>
        )
      })}
    </div>
  )
}
