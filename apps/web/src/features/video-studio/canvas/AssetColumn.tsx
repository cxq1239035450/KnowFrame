/**
 * @file 画布脚本源与视觉资产列
 * @description 组合脚本与知识、三视图、参考图片、可选视频参考及 AI 拓展，脚本定位到检视器，素材管理保留快捷操作与完整面板入口。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { Button } from 'antd'
import type React from 'react'
import { useCanvasEdit } from './canvas-edit'
import { useCanvasPanel } from './canvas-panel'
import { AssetMaterialCard } from './AssetMaterialCard'
import { AssetProductViewCard } from './AssetProductViewCard'
import { AssetReferenceCard } from './AssetReferenceCard'
import { AssetScriptCard } from './AssetScriptCard'
import './asset-column.css'

export function AssetColumn({
  generation,
  videoReference,
}: {
  generation: VideoGeneration
  videoReference?: React.ReactNode
}): React.JSX.Element {
  const open = useCanvasPanel()
  const { editScript } = useCanvasEdit()
  const onEdit = (): void => open({ view: 'assets' })
  return (
    <section className="kf-canvas-col kf-asset-column">
      <header className="kf-canvas-col__head">
        <h2 className="kf-canvas-col__title">
          <span>01</span>脚本与视觉资产
        </h2>
        <span className="kf-canvas-col__extra">
          <Button type="link" size="small" onClick={editScript}>
            去编辑
          </Button>
        </span>
      </header>
      <div className="kf-canvas-col__body">
        <AssetScriptCard generation={generation} />
        <AssetProductViewCard generation={generation} onEdit={onEdit} />
        <AssetReferenceCard generation={generation} onEdit={onEdit} />
        {videoReference}
        <AssetMaterialCard
          key={generation.id}
          generation={generation}
          onEdit={() => open({ view: 'materials' })}
        />
      </div>
    </section>
  )
}
