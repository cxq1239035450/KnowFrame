/**
 * @file 分段视频参考入口
 * @description 展示该分段的本地选区与参考维度，打开设置时不联动分镜编辑。
 */
import { PlusOutlined, VideoCameraOutlined } from '@ant-design/icons'
import { useCanvasSurface } from './canvas-surface'
import { formatClock, type CanvasSegment } from './canvas-segments'

export function SegmentVideoReference({
  segment,
}: {
  segment: CanvasSegment
}): React.JSX.Element | null {
  const canvas = useCanvasSurface()
  if (!canvas) return null
  const bound = canvas.bindings.get(segment.key)
  return (
    <button
      type="button"
      className="kf-reference-entry"
      aria-label={segment.label + (bound ? ' 设置视频参考' : ' 添加视频参考')}
      title={bound?.title}
      onClick={e => {
        e.stopPropagation()
        canvas.configure(segment)
      }}
      onDoubleClick={e => e.stopPropagation()}
    >
      {bound ? (
        <>
          <VideoCameraOutlined />
          <span>
            {bound.range.map(formatClock).join('–')} · {bound.dimensions.join('、')}
          </span>
          <strong>设置</strong>
        </>
      ) : (
        <>
          <PlusOutlined />
          添加视频参考
        </>
      )}
    </button>
  )
}
