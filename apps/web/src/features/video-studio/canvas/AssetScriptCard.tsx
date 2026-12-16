/**
 * @file 画布脚本与知识锚点卡片
 * @description 展示产品图、原始文案摘要、市场和知识引用，点击或使用键盘在右侧检视器打开脚本属性。
 */
import { RightOutlined } from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { Tag } from 'antd'
import type React from 'react'
import { useCanvasEdit } from './canvas-edit'

export function AssetScriptCard({
  generation,
}: {
  generation: VideoGeneration
}): React.JSX.Element {
  const anchors = [
    generation.personaCitation ? '行业画像 [P1]' : null,
    generation.trendCitation ? '爆款规律 [T1]' : null,
  ].filter((item): item is string => item !== null)
  const { editScript } = useCanvasEdit()
  const title = generation.inputText?.trim() || generation.title || '未命名任务'
  return (
    <div
      role="button"
      tabIndex={0}
      data-wire-out="col1-script"
      aria-label="在右侧检视器查看并编辑脚本"
      className="kf-canvas-card kf-canvas-card--clickable"
      onClick={editScript}
      onKeyDown={event => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        editScript()
      }}
    >
      <div className="kf-canvas-card__head">
        <span className="kf-canvas-card__title">外贸脚本与知识锚点</span>
        {generation.trade ? (
          <Tag color="blue" variant="filled" style={{ marginInlineEnd: 0 }}>
            外贸预设
          </Tag>
        ) : (
          <RightOutlined className="kf-canvas-meta" />
        )}
      </div>
      <div className="kf-asset-script">
        {generation.imageUrl ? (
          <img className="kf-asset-script__thumb" src={generation.imageUrl} alt="产品图" />
        ) : (
          <div className="kf-asset-script__thumb kf-asset-empty">无产品图</div>
        )}
        <div className="kf-asset-script__info">
          <div className="kf-asset-script__title" title={title}>
            {title}
          </div>
          <span className="kf-canvas-meta">
            知识引用 {generation.citations.length} 条 · 市场 {generation.market.toUpperCase()}
          </span>
          {anchors.length > 0 ? (
            <span className="kf-canvas-meta">{anchors.join(' · ')}</span>
          ) : null}
        </div>
      </div>
    </div>
  )
}
