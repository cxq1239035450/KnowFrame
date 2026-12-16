/**
 * @file 脚本重新生成操作
 * @description 脚本生成失败或中断时按原始输入重新生成；已有脚本的任务不展示，审核在镜头制作页生成前进行。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { App, Button } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useRegenerateVideoScript } from '../api/video-studio.api'
import { getGenerationActions } from '../generation-status'

export function ScriptActions({ generation }: { generation: VideoGeneration }): React.JSX.Element {
  const { message } = App.useApp()
  const actions = getGenerationActions(generation)
  const regenerate = useRegenerateVideoScript()
  const disabled = actions.disabled || regenerate.isPending
  const retry = async (): Promise<void> => {
    if (disabled) return
    try {
      await regenerate.mutateAsync({ id: generation.id, body: { attempt: generation.attempt } })
    } catch (error) {
      message.error(getErrorMessage(error))
    }
  }
  return (
    <Button type="primary" loading={regenerate.isPending} disabled={disabled} onClick={retry}>
      {actions.rescriptLabel}
    </Button>
  )
}
