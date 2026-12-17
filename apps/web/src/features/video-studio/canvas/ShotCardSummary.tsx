/**
 * @file 画布单镜内容摘要
 * @description 渲染单镜卡片主体内的绑定素材微缩图、运镜标题、字幕摘要与资源标签（鼠标悬停高亮画布资产血缘连线）。
 */
import { RESOURCE_LABELS } from '../shot-resources'
import { useCanvasEdit } from './canvas-edit'
import { shotBoundAssets, summarizeShotCopy, type CanvasAssetRef } from './canvas-lineage'
import type { CanvasShot } from './canvas-segments'
import { shotMovementTitle } from './shot-movement'

interface Props {
  shot: CanvasShot
  assetLookup: ReadonlyMap<string, CanvasAssetRef>
}

export function ShotCardSummary({ shot, assetLookup }: Props): React.JSX.Element {
  const { setHoveredAssetId } = useCanvasEdit()
  const bound = shotBoundAssets(shot.shot, assetLookup)
  const copy = summarizeShotCopy(shot.shot)
  const heading = shotMovementTitle(shot.visual) ?? copy.subline ?? copy.headline
  const hover = (imageId: string) => ({
    onMouseEnter: () => setHoveredAssetId?.(imageId),
    onMouseLeave: () => setHoveredAssetId?.(undefined),
  })
  return (
    <>
      {bound.length > 0 && (
        <span className="kf-segment-shot__thumbs">
          {bound.map(asset => (
            <span
              key={asset.id}
              className="kf-segment-shot__thumb"
              title={`${asset.code} · ${asset.label}`}
              {...hover(asset.id)}
            >
              <img src={asset.imageUrl} alt={asset.label} draggable={false} />
              <span>{asset.code}</span>
            </span>
          ))}
        </span>
      )}
      <strong className="kf-segment-shot__visual" title={shot.visual}>
        {heading}
      </strong>
      {copy.hasCaption && copy.headline !== heading && (
        <span className="kf-segment-shot__caption" title={copy.headline}>
          {copy.headline}
        </span>
      )}
      {!!shot.shot.resources?.length && (
        <span className="kf-segment-shot__chips">
          {shot.shot.resources.map(resource => {
            const ref = assetLookup.get(resource.imageId)
            return (
              <span
                key={`${resource.kind}-${resource.name}`}
                title={`${RESOURCE_LABELS[resource.kind]}：${resource.name}`}
                className="kf-resource-chip"
                {...hover(resource.imageId)}
              >
                {ref && <span className="kf-resource-chip__code">{ref.code}</span>}
                <span className="kf-resource-chip__name">{resource.name}</span>
              </span>
            )
          })}
        </span>
      )}
    </>
  )
}
