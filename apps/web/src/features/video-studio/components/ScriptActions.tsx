/**
 * @file 脚本操作
 * @description 重新生成脚本或跳转至镜头生成和已有素材的剪辑页。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { App, Button, Flex } from 'antd'
import { useNavigate } from 'react-router'
import { videoWorkflowUrl } from '../video-workflow'
import { getErrorMessage } from '@/lib/request'
import { useRegenerateVideoScript, useRetryScriptReview } from '../api/video-studio.api'
import type { GenerationActions } from '../generation-status'
import { ScriptReviewPanel } from './ScriptReviewPanel'

interface ScriptActionsProps {
  generation: VideoGeneration
  actions: GenerationActions
  onProduce: (generationId: string) => void
}

export function ScriptActions({
  generation,
  actions,
  onProduce,
}: ScriptActionsProps): React.JSX.Element {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const review = useRetryScriptReview()
  const regenerate = useRegenerateVideoScript()
  const disabled = actions.disabled || regenerate.isPending

  const handleRetry = async (): Promise<void> => {
    try {
      if (actions.editable) await review.mutateAsync(generation.id)
      else await regenerate.mutateAsync({ id: generation.id, body: {} })
    } catch (error) {
      message.error(`提交失败：${getErrorMessage(error)}`)
    }
  }

  return (
    <Flex vertical gap={8}>
      {actions.editable && (
        <ScriptReviewPanel
          generation={generation}
          disabled={disabled}
          reviewing={review.isPending}
          onReview={handleRetry}
        />
      )}
      <Flex gap={8} wrap>
        {actions.editable && (
          <Button
            type="primary"
            disabled={actions.disabled}
            onClick={() => onProduce(generation.id)}
          >
            准备素材与分镜
          </Button>
        )}
        {(generation.edit || generation.renderId) && (
          <Button onClick={() => void navigate(videoWorkflowUrl('edit', generation.id))}>
            去视频剪辑
          </Button>
        )}
        {!actions.editable && (
          <Button loading={regenerate.isPending} disabled={disabled} onClick={handleRetry}>
            {actions.rescriptLabel}
          </Button>
        )}
      </Flex>
    </Flex>
  )
}
