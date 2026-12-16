/**
 * @file 画布底栏缩放与小地图开关控件
 * @description 置于时间轴标题栏，折叠轨道后依然可操作。
 */
import { CompassOutlined, MinusOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Tooltip } from 'antd'
import { clampZoom, MAX_ZOOM, MIN_ZOOM, ZOOM_STEP } from './canvas-zoom'

export function CanvasZoom({
  value,
  onChange,
  onFit,
  minimapOpen,
  onToggleMinimap,
}: {
  value: number
  onChange: (value: number) => void
  onFit: () => void
  minimapOpen?: boolean
  onToggleMinimap?: () => void
}): React.JSX.Element {
  const set = (next: number): void => onChange(clampZoom(next))
  return (
    <div className="kf-canvas-zoom kf-canvas-hud" role="toolbar" aria-label="画布缩放与导航">
      <Button
        type="text"
        size="small"
        icon={<MinusOutlined />}
        aria-label="缩小画布"
        disabled={value <= MIN_ZOOM}
        onClick={() => set(value - ZOOM_STEP)}
      />
      <span className="kf-canvas-zoom__value">{Math.round(value * 100)}%</span>
      <Button
        type="text"
        size="small"
        icon={<PlusOutlined />}
        aria-label="放大画布"
        disabled={value >= MAX_ZOOM}
        onClick={() => set(value + ZOOM_STEP)}
      />
      <span className="kf-canvas-zoom__divider" />
      <Button type="text" size="small" onClick={onFit}>
        适应窗口
      </Button>
      {onToggleMinimap && (
        <>
          <span className="kf-canvas-zoom__divider" />
          <Tooltip title="鸟瞰小地图（Ctrl + 滚轮缩放，按住空白拖拽漫游）">
            <Button
              type={minimapOpen ? 'primary' : 'text'}
              ghost={minimapOpen}
              size="small"
              icon={<CompassOutlined />}
              aria-label="切换鸟瞰小地图"
              aria-pressed={minimapOpen}
              onClick={onToggleMinimap}
            >
              地图
            </Button>
          </Tooltip>
        </>
      )}
    </div>
  )
}
