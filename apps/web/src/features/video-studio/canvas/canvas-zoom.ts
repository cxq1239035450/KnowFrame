/**
 * @file 画布空间视口与缩放计算
 * @description 定义四列画布的基准尺寸、缩放范围与安全边距，提供「适应窗口」比例计算、以指针为中心的平滑缩放以及漫游位移边界收敛；全部为无副作用纯函数。
 */
export const MIN_ZOOM = 0.5
export const MAX_ZOOM = 1.4
export const ZOOM_STEP = 0.1
export const WHEEL_ZOOM_STEP = 0.08
/** 世界层左右各 16px 内边距，避免贴边裁切阴影 */
export const CANVAS_STAGE_PADDING = 32
/** 右侧悬浮检视器展开时的水平安全避让宽度（400px 面板 + 左右边距），允许将第 4 列向左拖出遮挡区 */
export const CANVAS_INSPECTOR_OVERLAY_INSET = 424
/** 四列与三条连线的最小宽度之和，需与 canvas.css 中 .kf-canvas-columns 的列宽保持一致 */
export const CANVAS_MIN_WIDTH = 306 + 464 + 369 + 323 + 26 * 3
export const CANVAS_MIN_HEIGHT = 560

export interface ViewportOffset {
  x: number
  y: number
}

export interface ViewportSize {
  width: number
  height: number
}

export function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100))
}

/** stageWidth 为舞台视口宽度；足够时保持 100%，否则缩小到四列加边距恰好放下 */
export function fitZoom(stageWidth: number): number {
  const usable = Math.max(0, stageWidth - CANVAS_STAGE_PADDING)
  return clampZoom(Math.min(1, Math.floor((usable / CANVAS_MIN_WIDTH) * 100) / 100))
}

/** 收敛漫游偏移；右侧悬浮面板展开时传入 rightOverlayInset，使右侧列可向左平移避开浮层且不改变画布缩放比例 */
export function clampPan(
  pan: ViewportOffset,
  stage: ViewportSize,
  world: ViewportSize,
  scale: number,
  rightOverlayInset = 0,
): ViewportOffset {
  if (stage.width <= 0 || stage.height <= 0) return pan
  const scaledWidth = world.width * scale
  const scaledHeight = world.height * scale
  const safeRight = Math.max(0, Math.min(rightOverlayInset, stage.width * 0.65))
  const minX = Math.min(0, stage.width - safeRight - scaledWidth)
  const maxX = Math.max(0, (stage.width - scaledWidth) / 2, 24)
  const minY = Math.min(0, stage.height - scaledHeight)
  const maxY = 24
  return {
    x: Math.round(Math.min(maxX, Math.max(minX, pan.x))),
    y: Math.round(Math.min(maxY, Math.max(minY, pan.y))),
  }
}

/** 以视口内某点（如鼠标坐标）为锚点计算缩放后的新位移，保证锚点下的画布坐标原地不动 */
export function zoomAroundPoint(
  currentScale: number,
  targetScale: number,
  pan: ViewportOffset,
  anchor: ViewportOffset,
): { scale: number; pan: ViewportOffset } {
  const nextScale = clampZoom(targetScale)
  if (nextScale === currentScale || currentScale <= 0) {
    return { scale: nextScale, pan }
  }
  const worldX = (anchor.x - pan.x) / currentScale
  const worldY = (anchor.y - pan.y) / currentScale
  return {
    scale: nextScale,
    pan: {
      x: Math.round(anchor.x - worldX * nextScale),
      y: Math.round(anchor.y - worldY * nextScale),
    },
  }
}

/** 计算小地图中当前视口指示框的归一化位置与尺寸（0..1） */
export function minimapViewportRect(
  pan: ViewportOffset,
  stage: ViewportSize,
  world: ViewportSize,
  scale: number,
): { left: number; top: number; width: number; height: number } {
  const safeW = Math.max(1, world.width * scale)
  const safeH = Math.max(1, world.height * scale)
  const rawLeft = -pan.x / safeW
  const rawTop = -pan.y / safeH
  const width = Math.min(1, Math.max(0.08, stage.width / safeW))
  const height = Math.min(1, Math.max(0.08, stage.height / safeH))
  return {
    left: Math.min(1 - width, Math.max(0, rawLeft)),
    top: Math.min(1 - height, Math.max(0, rawTop)),
    width,
    height,
  }
}

/** 视口由平移接管，键盘焦点移到裁切区域时保留一圈可见的焦点边框。 */
export function focusOffset(start: number, end: number, size: number): number {
  const inset = 8
  if (start < inset) return inset - start
  return Math.min(0, size - inset - end)
}
