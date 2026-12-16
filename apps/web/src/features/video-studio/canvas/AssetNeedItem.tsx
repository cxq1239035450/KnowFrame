/**
 * @file 素材需求与分镜定位行
 * @description 展示素材状态和版本，可定位仍存在的目标分镜。单张重试沿用工作台已有的审核与槽位校验。
 */
import { ReloadOutlined, WarningOutlined } from '@ant-design/icons'
import {
  VideoMaterialNeedStatus,
  type VideoGeneration,
  type VideoMaterialNeed,
} from '@knowframe/shared'
import { Button, Tag, Tooltip } from 'antd'
import type { RetryMaterialNeedController } from '../hooks/useRetryMaterialNeed'
import { MATERIAL_NEED_STATUS_META } from '../material-needs'
import { MATERIAL_VERSION_STATUS_META, sortedVersions } from '../material-versions'
import { useCanvasEdit } from './canvas-edit'
import { buildCanvasSegments } from './canvas-segments'

export function AssetNeedItem({
  need,
  generation,
  retry,
}: {
  need: VideoMaterialNeed
  generation: VideoGeneration
  retry: RetryMaterialNeedController
}): React.JSX.Element {
  const { editSegment } = useCanvasEdit()
  const locate = (index: number): void => {
    const segment = buildCanvasSegments(generation.shots, generation.clipSplitMode).find(item =>
      item.shots.some(shot => shot.index === index),
    )
    if (segment) editSegment(segment.key, index)
  }
  const versions = sortedVersions(need)
  const failed = need.status === VideoMaterialNeedStatus.FAILED
  const deleted = need.status === VideoMaterialNeedStatus.COMPLETED && !need.imageUrl
  const meta = MATERIAL_NEED_STATUS_META[need.status]
  const retryBlock = failed ? retry.blockReason(need) : undefined
  return (
    <div className={'kf-asset-need' + (failed ? ' kf-asset-need--failed' : '')}>
      {need.imageUrl && (
        <img className="kf-asset-need__thumb" src={need.imageUrl} alt={need.name} />
      )}
      <div className="kf-asset-need__info">
        <div className="kf-asset-need__head">
          {failed && <WarningOutlined />}
          <span className="kf-asset-need__name" title={`${need.name} · ${need.purpose}`}>
            {need.name}
          </span>
          {!failed && (
            <Tag color={deleted ? 'warning' : meta.color} variant="filled">
              {deleted ? '参考图已删除' : meta.label}
            </Tag>
          )}
          {failed && (
            <Tooltip title={retryBlock ?? '重新生成这张图片'}>
              <Button
                size="small"
                type="text"
                danger
                icon={<ReloadOutlined />}
                loading={retry.retryingId === need.id}
                disabled={Boolean(retryBlock)}
                aria-label={`重新生成 ${need.name}`}
                className="kf-asset-need__retry"
                onClick={() => retry.retry(need)}
              />
            </Tooltip>
          )}
        </div>
        <div className="kf-asset-need__targets">
          {failed && (
            <span className="kf-asset-need__error" title={need.error ?? undefined}>
              {need.error || '生成失败'}
            </span>
          )}
          {need.shotIndexes.map(index =>
            generation.shots[index] ? (
              <button
                key={index}
                type="button"
                aria-label={`定位镜头 S${index + 1}`}
                onClick={() => locate(index)}
              >
                S{index + 1}
              </button>
            ) : (
              <span key={index}>S{index + 1} 已移除</span>
            ),
          )}
        </div>
        {need.note && <span className="kf-canvas-meta">{need.note}</span>}
        {versions.length > 0 && (
          <div className="kf-asset-need__versions">
            {versions.map(version => {
              const state = MATERIAL_VERSION_STATUS_META[version.status]
              const completed = version.status === VideoMaterialNeedStatus.COMPLETED
              return (
                <Tag
                  key={version.id}
                  color={version.adopted ? 'blue' : completed ? undefined : state.color}
                  variant="filled"
                  title={version.error ?? state.label}
                >
                  v{version.version}
                  {version.adopted ? ' ✓' : completed ? '' : ` · ${state.label}`}
                </Tag>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
