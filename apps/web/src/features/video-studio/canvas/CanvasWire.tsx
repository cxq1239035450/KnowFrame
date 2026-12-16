/**
 * @file 画布列间连线
 * @description 两列之间的贝塞尔连线装饰，表达资产 → 分段 → 镜头 → 成片的单主干流向；纯展示，不参与交互。
 */
export function CanvasWire(): React.JSX.Element {
  return (
    <div className="kf-canvas-wire" aria-hidden>
      <svg viewBox="0 0 32 240" preserveAspectRatio="none">
        <path d="M2 40 C 18 40, 14 200, 30 200" />
        <circle cx="2" cy="40" r="3" />
        <circle cx="30" cy="200" r="3" />
      </svg>
    </div>
  )
}
