/**
 * @file 脚本审核操作
 * @description 提交和重试脚本审核，允许失败或中断任务按原始输入重新生成。跨页入口由任务面板提供。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { App, Button } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useRegenerateVideoScript, useRetryScriptReview } from '../api/video-studio.api'
import { getGenerationActions } from '../generation-status'
import { ScriptReviewPanel } from './ScriptReviewPanel'

export function ScriptActions({ generation }: { generation: VideoGeneration }): React.JSX.Element {
  const { message } = App.useApp()
  const actions = getGenerationActions(generation)
  const review = useRetryScriptReview()
  const regenerate = useRegenerateVideoScript()
  const disabled =
    actions.disabled || generation.scriptReview.running || review.isPending || regenerate.isPending
  const retry = async (): Promise<void> => {
    if (disabled) return
    try {
      if (actions.editable) await review.mutateAsync(generation.id)
      else
        await regenerate.mutateAsync({ id: generation.id, body: { attempt: generation.attempt } })
    } catch (error) {
      message.error(getErrorMessage(error))
    }
  }
  if (!actions.editable)
    return (
      <Button type="primary" loading={regenerate.isPending} disabled={disabled} onClick={retry}>
        {actions.rescriptLabel}
      </Button>
    )
  return (
    <ScriptReviewPanel
      generation={generation}
      disabled={disabled}
      reviewing={review.isPending}
      onReview={retry}
    />
  )
}
