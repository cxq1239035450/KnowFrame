/**
 * @file 产品三视图空状态与跳过面板
 * @description 尚未生成设定图或已确认“本片无需产品三视图”时提供生成、上传、跳过和恢复入口，供无单一主产品的企业实力、车间纪实或知识讲解任务直接推进到分镜审核。
 */
import { HistoryOutlined, ReloadOutlined } from '@ant-design/icons'
import type { ProductViewSet } from '@knowframe/shared'
import { Button, Flex, Result } from 'antd'
import type React from 'react'

interface Props {
  set: ProductViewSet
  generationRunning: boolean
  busy: boolean
  generating: boolean
  confirming: boolean
  versionCount: number
  uploadButton: (label: string) => React.JSX.Element
  onGenerate: () => void
  onSkip: () => void
  onUnskip: () => void
  onOpenHistory: () => void
}

export function ProductViewsFallbackCard({
  set,
  generationRunning,
  busy,
  generating,
  confirming,
  versionCount,
  uploadButton,
  onGenerate,
  onSkip,
  onUnskip,
  onOpenHistory,
}: Props): React.JSX.Element {
  if (set.skipped) {
    return (
      <Result
        status="success"
        title="已选择无需产品三视图"
        subTitle="适合企业实力、车间纪实、知识问答或无单一固定产品场景。生成各镜头时不再附带三视图设定图，随时可重新生成或上传恢复。"
        extra={
          <Flex gap={8} justify="center" wrap>
            <Button
              icon={<ReloadOutlined />}
              loading={generating}
              disabled={generationRunning || busy}
              onClick={onGenerate}
            >
              生成产品三视图
            </Button>
            {uploadButton('上传三视图')}
            {versionCount > 0 && (
              <Button icon={<HistoryOutlined />} onClick={onOpenHistory}>
                历史版本（{versionCount}）
              </Button>
            )}
            {set.current && (
              <Button loading={confirming} disabled={busy} onClick={onUnskip}>
                恢复并确认当前设定图
              </Button>
            )}
          </Flex>
        }
      />
    )
  }

  return (
    <Result
      status="info"
      title={generationRunning ? '脚本生成中，完成后可生成或跳过设定图' : '还没有产品三视图设定图'}
      subTitle="设定图包含正面、侧面和背面，用于保持各镜头的产品外观一致；若本片无单一固定主产品，可直接跳过。"
      extra={
        <Flex gap={8} justify="center" wrap>
          <Button
            type="primary"
            loading={generating}
            disabled={generationRunning || busy}
            onClick={onGenerate}
          >
            生成产品三视图
          </Button>
          {uploadButton('上传三视图')}
          <Button
            loading={confirming}
            disabled={generationRunning || busy}
            onClick={onSkip}
          >
            本片无需三视图，下一步
          </Button>
        </Flex>
      }
    />
  )
}
