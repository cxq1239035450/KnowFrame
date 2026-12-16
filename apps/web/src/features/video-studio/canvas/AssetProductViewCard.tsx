/**
 * @file 画布产品三视图设定图卡片
 * @description 展示产品三视图、确认状态与可切换的版本。待确认时支持直接锁定，上传替换与重新生成沿用快捷面板。
 */
import { CheckOutlined, LockOutlined } from '@ant-design/icons'
import type { ProductViewSet, VideoGeneration } from '@knowframe/shared'
import { App, Button, Flex, Image, Skeleton, Tag } from 'antd'
import type React from 'react'
import { getErrorMessage } from '@/lib/request'
import {
  useConfirmProductViews,
  useProductViews,
  useSelectProductView,
} from '../api/product-views.api'
import { checkConfirmable, productViewErrorMessage, selectableVersions } from '../product-views'
import { AssetQuickPopover } from './AssetQuickPopover'
import { AssetLoadError } from './AssetLoadError'
import { ProductViewQuick } from './ProductViewQuick'

function statusTag(set: ProductViewSet | undefined): React.JSX.Element | null {
  if (!set) return null
  if (set.running)
    return (
      <Tag color="blue" variant="filled" style={{ marginInlineEnd: 0 }}>
        生成中
      </Tag>
    )
  if (set.skipped)
    return (
      <Tag variant="filled" style={{ marginInlineEnd: 0 }}>
        无需三视图
      </Tag>
    )
  if (set.confirmed)
    return (
      <span className="kf-asset-views__locked">
        <LockOutlined /> 已锁定
      </span>
    )
  return null
}

export function AssetProductViewCard({
  generation,
  onEdit,
}: {
  generation: VideoGeneration
  onEdit: () => void
}): React.JSX.Element {
  const { message } = App.useApp()
  const {
    data: set,
    isLoading,
    isError,
    error,
    refetch,
  } = useProductViews(generation.id, generation.running)
  const confirm = useConfirmProductViews()
  const select = useSelectProductView()
  const versions = set ? selectableVersions(set) : []
  const total = set?.history.length ?? 0
  const busy =
    generation.running ||
    generation.scriptReview.running ||
    Boolean(set?.running) ||
    confirm.isPending ||
    select.isPending
  const confirmableId =
    set && !set.confirmed && !set.skipped && checkConfirmable(set).ok ? set.current?.id : undefined

  const lockNow = async (): Promise<void> => {
    if (!confirmableId) return
    try {
      await confirm.mutateAsync({ generationId: generation.id, viewId: confirmableId })
      message.success('已确认锁定产品三视图')
    } catch (err) {
      message.error(productViewErrorMessage(getErrorMessage(err)))
    }
  }

  const switchVersion = async (viewId: string): Promise<void> => {
    try {
      await select.mutateAsync({ generationId: generation.id, viewId })
      message.success('已切换设定图版本，请确认锁定')
    } catch (err) {
      message.error(productViewErrorMessage(getErrorMessage(err)))
    }
  }

  return (
    <div className="kf-canvas-card kf-asset-views" data-wire-out="col1-views">
      <div className="kf-canvas-card__head">
        <span className="kf-canvas-card__title">产品三视图</span>
        <Flex align="center" gap={6}>
          {!isError && !confirmableId && statusTag(set)}
          {!isError && confirmableId && (
            <Button
              size="small"
              type="primary"
              icon={<CheckOutlined />}
              loading={confirm.isPending}
              disabled={busy}
              onClick={() => void lockNow()}
            >
              确认锁定
            </Button>
          )}
        </Flex>
      </div>
      {isLoading ? (
        <Skeleton.Image active className="kf-asset-skeleton" />
      ) : isError ? (
        <AssetLoadError label="设定图" error={error} refetch={refetch} />
      ) : set?.current?.imageUrl && !set.skipped ? (
        <Image
          className="kf-asset-views__image"
          src={set.current.imageUrl}
          alt="产品三视图"
          preview={{ mask: '点击放大预览' }}
        />
      ) : (
        <div className="kf-asset-empty kf-asset-views__empty">
          {set?.running ? '设定图生成中…' : set?.skipped ? '本片已设无需三视图' : '暂无设定图'}
        </div>
      )}
      {!isError && !isLoading && (
        <div className="kf-asset-row">
          <div className="kf-asset-version-pills" aria-label="设定图版本">
            {versions.length === 0 ? (
              <span className="kf-canvas-meta">暂无版本</span>
            ) : (
              versions.map(item => {
                const version = total - (set?.history.indexOf(item) ?? 0)
                const current = item.id === set?.current?.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={busy || current}
                    aria-pressed={current}
                    title={current ? `当前采用 v${version}` : `切换到 v${version}`}
                    className={
                      'kf-asset-version-pill' + (current ? ' kf-asset-version-pill--active' : '')
                    }
                    onClick={() => void switchVersion(item.id)}
                  >
                    v{version}
                    {current ? ' ✓' : ''}
                  </button>
                )
              })
            )}
          </div>
          <AssetQuickPopover label="管理设定图" hint="一张图含正面、侧面、背面" onDetail={onEdit}>
            <ProductViewQuick generation={generation} />
          </AssetQuickPopover>
        </div>
      )}
    </div>
  )
}
