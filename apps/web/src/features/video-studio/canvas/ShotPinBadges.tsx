/**
 * @file 分镜卡右上角贴身批注与异常素材徽章
 * @description 借鉴 Figma 批注针与 Dify 节点异常标，将定位到当前镜头的待处理双审建议与失败/运行中 AI 素材需求直接挂载在 ShotCard 右上角；点击失败素材气泡可直接对单张失败图片点击「重新生成」，也可送交右侧创作助手改稿或进入素材拓展管理。
 */
import {
  CheckOutlined,
  CommentOutlined,
  ExclamationCircleFilled,
  LoadingOutlined,
  ReloadOutlined,
  RobotOutlined,
} from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { Button, Flex, Popover, Tag, Tooltip, Typography } from 'antd'
import { useRetryMaterialNeed } from '../hooks/useRetryMaterialNeed'
import { SuggestionStatus, suggestionKey } from '../review-suggestion-status'
import { useCanvasEdit } from './canvas-edit'
import type { ShotPinSummary } from './canvas-lineage'
import { useCanvasPanel } from './canvas-panel'

interface Props {
  generation: VideoGeneration
  shotIndex: number
  pin: ShotPinSummary | undefined
}

export function ShotPinBadges({
  generation,
  shotIndex,
  pin,
}: Props): React.JSX.Element | null {
  const { reviewTracking, askCopilot } = useCanvasEdit()
  const openPanel = useCanvasPanel()
  const retryCtrl = useRetryMaterialNeed(generation)
  if (!pin) return null
  const { suggestions, failedNeeds, runningNeeds } = pin
  if (!suggestions.length && !failedNeeds.length && !runningNeeds.length) return null

  const stop = (event: React.SyntheticEvent): void => {
    event.stopPropagation()
  }

  return (
    <span className="kf-shot-pins" onClick={stop} onKeyDown={stop}>
      {failedNeeds.length > 0 && (
        <Popover
          trigger="click"
          placement="topRight"
          content={
            <Flex vertical gap={8} style={{ width: 296 }} onClick={stop}>
              <Typography.Text strong type="danger">
                S{shotIndex + 1} 关联的 AI 素材生成失败（{failedNeeds.length} 项）
              </Typography.Text>
              {failedNeeds.map(need => {
                const blocked = retryCtrl.blockReason(need)
                return (
                  <div key={need.id} className="kf-shot-pin-card kf-shot-pin-card--error">
                    <Flex align="center" justify="space-between" gap={6}>
                      <Typography.Text strong style={{ minWidth: 0, flex: 1 }}>
                        {need.name}
                      </Typography.Text>
                      <Tooltip title={blocked ?? '重新生成这张图片'}>
                        <Button
                          size="small"
                          type="text"
                          danger
                          icon={<ReloadOutlined />}
                          loading={retryCtrl.retryingId === need.id}
                          disabled={Boolean(blocked)}
                          aria-label={`重新生成 ${need.name}`}
                          onClick={() => retryCtrl.retry(need)}
                        />
                      </Tooltip>
                    </Flex>
                    <div className="kf-canvas-meta" style={{ marginTop: 4 }}>
                      {need.error ?? need.note ?? need.purpose}
                    </div>
                  </div>
                )
              })}
              <Flex gap={6} wrap>
                <Button
                  size="small"
                  onClick={() => openPanel({ view: 'review' })}
                >
                  调整提示词
                </Button>
                <Button
                  size="small"
                  icon={<RobotOutlined />}
                  onClick={() =>
                    askCopilot(
                      `第 ${shotIndex + 1} 镜的 AI 拓展素材（${failedNeeds.map(n => n.name).join('、')}）生成失败，请帮我改写该镜画面描述以复用现有实拍参考图。`,
                    )
                  }
                >
                  让助手改用现有图
                </Button>
              </Flex>
            </Flex>
          }
        >
          <button
            type="button"
            className="kf-shot-pin kf-shot-pin--error"
            aria-label={`镜头 S${shotIndex + 1} 有 ${failedNeeds.length} 项关联素材生成失败`}
          >
            <ExclamationCircleFilled />
            <span>素材失败</span>
          </button>
        </Popover>
      )}

      {failedNeeds.length === 0 && runningNeeds.length > 0 && (
        <Tag color="processing" variant="filled" style={{ marginInlineEnd: 0, fontSize: 11 }}>
          <LoadingOutlined /> 生图中
        </Tag>
      )}

      {suggestions.length > 0 && (
        <Popover
          trigger="click"
          placement="topRight"
          content={
            <Flex vertical gap={8} style={{ width: 300 }} onClick={stop}>
              <Typography.Text strong>
                S{shotIndex + 1} 待处理双审建议（{suggestions.length} 条）
              </Typography.Text>
              {suggestions.map(item => {
                const key = suggestionKey(item)
                return (
                  <div key={key} className="kf-shot-pin-card">
                    <Typography.Text strong style={{ fontSize: 12 }}>
                      {item.label}
                    </Typography.Text>
                    <Typography.Paragraph
                      style={{ fontSize: 12, marginBottom: 6 }}
                      type="secondary"
                    >
                      {item.detail}
                    </Typography.Paragraph>
                    <Flex gap={6} wrap>
                      <Button
                        size="small"
                        type="primary"
                        ghost
                        icon={<RobotOutlined />}
                        onClick={() =>
                          askCopilot(
                            `请针对第 ${shotIndex + 1} 镜的双审意见「${item.label}：${item.detail}」给出分镜修改提案。`,
                          )
                        }
                      >
                        让助手改这镜
                      </Button>
                      {reviewTracking && (
                        <>
                          <Button
                            size="small"
                            icon={<CheckOutlined />}
                            onClick={() => reviewTracking.mark([key], SuggestionStatus.DONE)}
                          >
                            已处理
                          </Button>
                          <Button
                            size="small"
                            type="text"
                            onClick={() => reviewTracking.mark([key], SuggestionStatus.IGNORED)}
                          >
                            忽略
                          </Button>
                        </>
                      )}
                    </Flex>
                  </div>
                )
              })}
            </Flex>
          }
        >
          <button
            type="button"
            className="kf-shot-pin kf-shot-pin--warn"
            aria-label={`镜头 S${shotIndex + 1} 有 ${suggestions.length} 条待处理审核建议`}
          >
            <CommentOutlined />
            <span>{suggestions.length}</span>
          </button>
        </Popover>
      )}
    </span>
  )
}
