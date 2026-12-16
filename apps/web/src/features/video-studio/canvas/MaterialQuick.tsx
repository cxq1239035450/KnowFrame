/**
 * @file 素材拓展快捷操作
 * @description 资产列「管理素材拓展」气泡的内容：每项需求的完整预览、状态、目标镜头与用途、失败原因；失败项提供单张「重新生成」按钮，已完成的项可切换采用版本、删除旧版本、继续优化生成新版本或从清单移除。待确认与失败的项也可批量确认生成或让 Agent 重新分析。
 */
import { DeleteOutlined, ReloadOutlined, ThunderboltOutlined } from '@ant-design/icons'
import {
  VIDEO_MAX_REFERENCE_IMAGES,
  type VideoGeneration,
  type VideoMaterialNeed,
  VideoMaterialNeedStatus,
} from '@knowframe/shared'
import { App, Button, Flex, Image, Popconfirm, Skeleton, Tag, Tooltip, Typography } from 'antd'
import { getErrorMessage } from '@/lib/request'
import {
  useDeleteMaterialNeed,
  useGenerateMaterialNeeds,
  useMaterialNeeds,
  useProposeMaterialNeeds,
} from '../api/material-needs.api'
import { useReferenceImages } from '../api/reference-images.api'
import { MaterialNeedVersions } from '../components/MaterialNeedVersions'
import { useRetryMaterialNeed } from '../hooks/useRetryMaterialNeed'
import {
  isEditableNeed,
  MATERIAL_NEED_STATUS_META,
  remainingMaterialSlots,
} from '../material-needs'
import { REVIEW_EXPIRY_WARNING } from '../production-review'

function NeedRow({
  need,
  generationId,
  locked,
  shotCount,
  reviewCurrent,
  retrying,
  retryBlock,
  onRetry,
}: {
  need: VideoMaterialNeed
  generationId: string
  locked: boolean
  shotCount: number
  reviewCurrent: boolean
  retrying: boolean
  retryBlock: string | undefined
  onRetry: () => void
}): React.JSX.Element {
  const { message } = App.useApp()
  const remove = useDeleteMaterialNeed()
  const meta = MATERIAL_NEED_STATUS_META[need.status]
  const completed = need.status === VideoMaterialNeedStatus.COMPLETED
  const failed = need.status === VideoMaterialNeedStatus.FAILED
  const shots = need.shotIndexes
    .map(index => (index < shotCount ? `镜头 ${index + 1}` : `镜头 ${index + 1}（已删除）`))
    .join('、')
  return (
    <div className="kf-asset-quick__need">
      <div className="kf-asset-quick__need-thumb">
        {need.imageUrl ? (
          <Image src={need.imageUrl} alt={need.name} />
        ) : (
          <span className="kf-canvas-meta">{meta.label}</span>
        )}
      </div>
      <Flex vertical gap={4} style={{ minWidth: 0, flex: 1 }}>
        <Flex gap={6} align="center" wrap>
          <Typography.Text strong className="kf-asset-quick__need-name">
            {need.name}
          </Typography.Text>
          <Tag color={meta.color} variant="filled" style={{ marginInlineEnd: 0 }}>
            {meta.label}
          </Tag>
          {failed && (
            <Tooltip title={retryBlock ?? '重新生成这张图片'}>
              <Button
                size="small"
                type="text"
                danger
                icon={<ReloadOutlined />}
                loading={retrying}
                disabled={Boolean(retryBlock)}
                aria-label={`重新生成 ${need.name}`}
                onClick={onRetry}
              />
            </Tooltip>
          )}
          {completed && (
            <Popconfirm
              title="从清单移除？已加入的参考图与分镜绑定会保留。"
              okText="移除"
              cancelText="取消"
              onConfirm={() =>
                remove.mutate(
                  { generationId, needId: need.id },
                  { onError: err => message.error(getErrorMessage(err)) },
                )
              }
            >
              <Button
                size="small"
                type="text"
                danger
                icon={<DeleteOutlined />}
                aria-label={`从清单移除 ${need.name}`}
                className="kf-asset-quick__need-remove"
              />
            </Popconfirm>
          )}
        </Flex>
        <Typography.Text type="secondary" className="kf-asset-quick__need-meta">
          {shots}
          {need.purpose ? ` · ${need.purpose}` : ''}
        </Typography.Text>
        {failed && need.error && (
          <Typography.Text type="danger" className="kf-asset-quick__need-meta">
            上次失败：{need.error}
          </Typography.Text>
        )}
        {need.note && (
          <Typography.Text type="warning" className="kf-asset-quick__need-meta">
            {need.note}
          </Typography.Text>
        )}
        {completed && (
          <MaterialNeedVersions
            generationId={generationId}
            need={need}
            locked={locked}
            reviewCurrent={reviewCurrent}
          />
        )}
      </Flex>
    </div>
  )
}

export function MaterialQuick({
  generation: g,
}: {
  generation: VideoGeneration
}): React.JSX.Element {
  const { message, modal } = App.useApp()
  const { data: set, isLoading, error } = useMaterialNeeds(g.id)
  const refs = useReferenceImages(g.id)
  const propose = useProposeMaterialNeeds()
  const generate = useGenerateMaterialNeeds()
  const retryCtrl = useRetryMaterialNeed(g)

  if (isLoading) return <Skeleton active paragraph={{ rows: 4 }} />
  if (!set) return <Typography.Text type="danger">{getErrorMessage(error)}</Typography.Text>

  const locked = g.running || g.scriptReview.running
  const proposing = set.proposing || propose.isPending
  const pending = set.items.filter(item => isEditableNeed(item) && item.id)
  const slots = remainingMaterialSlots(refs.data?.references.length ?? 0, set)
  const generateBlock = locked
    ? '任务执行中，暂不能生成'
    : pending.length > slots
      ? `参考图最多 ${VIDEO_MAX_REFERENCE_IMAGES} 张，当前还能生成 ${slots} 张，请在精细操作中取消部分项`
      : undefined

  const confirmGenerate = (): void => {
    modal.confirm({
      title: `确认生成 ${pending.length} 张 AI 画面参考图？`,
      content: (
        <Flex vertical gap={8}>
          <Typography.Text>
            将由本机 Agent 逐张生成，每张可能需要几分钟，可以离开页面稍后查看。
          </Typography.Text>
          <Typography.Text>
            生成的图片会标注为“AI
            生成”，加入参考图并绑定到目标镜头，只能参考构图、场景与外观：不能代替【需实拍素材】的镜头，也不能补充[待补充：…]的事实。
          </Typography.Text>
          {g.productionReviewCurrent && (
            <Typography.Text type="warning">素材拓展{REVIEW_EXPIRY_WARNING}</Typography.Text>
          )}
        </Flex>
      ),
      okText: '确认生成',
      cancelText: '取消',
      onOk: () =>
        generate
          .mutateAsync({ generationId: g.id, body: { ids: pending.map(item => item.id) } })
          .then(() => void message.success('已开始生成，完成后会自动加入参考图'))
          .catch((err: unknown) => void message.error(getErrorMessage(err))),
    })
  }

  return (
    <Flex vertical gap={12}>
      {set.proposing && <Tag color="processing">Agent 正在按分镜分析需要的画面参考图…</Tag>}
      {set.proposalError && (
        <Typography.Text type="danger">上次分析未完成：{set.proposalError}</Typography.Text>
      )}
      {set.items.length === 0 ? (
        <div className="kf-asset-empty kf-asset-quick__empty">
          还没有素材拓展需求，可以让 Agent 按分镜分析
        </div>
      ) : (
        <Image.PreviewGroup>
          <Flex vertical gap={10}>
            {set.items.map(need => (
              <NeedRow
                key={need.id}
                need={need}
                generationId={g.id}
                locked={locked}
                shotCount={g.shots.length}
                reviewCurrent={Boolean(g.productionReviewCurrent)}
                retrying={retryCtrl.retryingId === need.id}
                retryBlock={retryCtrl.blockReason(need)}
                onRetry={() => retryCtrl.retry(need)}
              />
            ))}
          </Flex>
        </Image.PreviewGroup>
      )}
      <Flex gap={8} wrap>
        {pending.length > 0 && (
          <Tooltip title={generateBlock}>
            <Button
              type="primary"
              icon={<ThunderboltOutlined />}
              disabled={Boolean(generateBlock) || proposing}
              loading={generate.isPending}
              onClick={confirmGenerate}
            >
              生成待确认项（{pending.length}）
            </Button>
          </Tooltip>
        )}
        <Button
          loading={proposing}
          disabled={locked || !g.shots.length}
          onClick={() =>
            propose.mutate(
              { generationId: g.id, body: {} },
              { onError: err => message.error(getErrorMessage(err)) },
            )
          }
        >
          {pending.length ? '重新分析' : '让 Agent 分析'}
        </Button>
      </Flex>
    </Flex>
  )
}
