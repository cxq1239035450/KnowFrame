/**
 * @file 画布右下角鸟瞰小地图
 * @description 按四列比例渲染轻量鸟瞰导航框并标出当前视口位置；点击小地图任意位置可将视口中心快速平移到对应区域。
 */
import { minimapViewportRect, type ViewportOffset, type ViewportSize } from './canvas-zoom'

const COLUMN_LANES = [
  { key: '01', label: '01 资产', weight: 300 },
  { key: '02', label: '02 分镜', weight: 460 },
  { key: '03', label: '03 双审', weight: 400 },
  { key: '04', label: '04 合成', weight: 360 },
] as const

interface Props {
  pan: ViewportOffset
  stage: ViewportSize
  world: ViewportSize
  scale: number
  onJump: (ratioX: number, ratioY: number) => void
}

export function CanvasMinimap({ pan, stage, world, scale, onJump }: Props): React.JSX.Element {
  const rect = minimapViewportRect(pan, stage, world, scale)
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="画布鸟瞰小地图，点击定位视口"
      className="kf-canvas-minimap kf-canvas-hud"
      onClick={event => {
        const box = event.currentTarget.getBoundingClientRect()
        if (box.width <= 0 || box.height <= 0) return
        onJump(
          (event.clientX - box.left) / box.width,
          (event.clientY - box.top) / box.height,
        )
      }}
      onKeyDown={event => {
        if (event.key === 'Home') {
          event.preventDefault()
          onJump(0, 0)
        }
      }}
    >
      <div className="kf-canvas-minimap__lanes">
        {COLUMN_LANES.map(lane => (
          <div
            key={lane.key}
            className="kf-canvas-minimap__lane"
            style={{ flexGrow: lane.weight }}
          >
            <span>{lane.key}</span>
          </div>
        ))}
      </div>
      <div
        className="kf-canvas-minimap__viewport"
        style={{
          left: `${Math.round(rect.left * 1000) / 10}%`,
          top: `${Math.round(rect.top * 1000) / 10}%`,
          width: `${Math.round(rect.width * 1000) / 10}%`,
          height: `${Math.round(rect.height * 1000) / 10}%`,
        }}
      />
    </div>
  )
}
