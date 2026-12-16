/**
 * @file 脚本设置失配提示
 * @description 脚本按写作时的镜头生成设置编写（第一镜安排、分段与旁白都依赖它）；当前设置与写作时不同时列出差异，并提供“按新设置重写脚本”。重写会调用模型并覆盖当前脚本与分镜，确认后才提交，且绑定本次加载的生成轮次。写作设置未知（旧任务）时不显示。
 */
import type { VideoClipModel, VideoGeneration, VideoScriptSettings } from '@knowframe/shared'
import { Alert, App, Button, Tooltip } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useRegenerateVideoScript } from '../api/video-studio.api'
import { scriptSettingsChanges } from '../script-settings'

interface Props {
  generation: VideoGeneration
  current: VideoScriptSettings
  defaultModel?: VideoClipModel
  /** 暂不能重写的原因，例如还有未保存的设置修改 */
  blockedReason?: string
  banner?: boolean
}

export function ScriptSettingsAlert({
  generation: g,
  current,
  defaultModel,
  blockedReason,
  banner,
}: Props): React.JSX.Element | null {
  const { message, modal } = App.useApp()
  const regenerate = useRegenerateVideoScript()
  if (!g.scriptSettings) return null
  const changes = scriptSettingsChanges(g.scriptSettings, current, defaultModel)
  if (!changes.length) return null
  const reason =
    blockedReason ??
    (g.running
      ? '任务执行中，完成后再重写'
      : g.scriptReview.running
        ? '正在审核，完成后再重写'
        : undefined)
  const confirm = (): void => {
    const attempt = g.attempt
    modal.confirm({
      title: '按新设置重写脚本？',
      content:
        '将调用模型按当前已保存的设置重新编写脚本，并覆盖当前脚本、分镜与分镜中的资源绑定（可在草稿历史中找回）。重写完成后需要重新审核。',
      okText: '重写脚本',
      cancelText: '取消',
      onOk: async () => {
        try {
          await regenerate.mutateAsync({ id: g.id, body: { attempt } })
          void message.success('已提交，正在按新设置重写脚本')
        } catch (error) {
          void message.error(getErrorMessage(error))
        }
      },
    })
  }
  return (
    <Alert
      type="warning"
      showIcon
      banner={banner}
      title={`脚本按旧设置编写：${changes.join('；')}`}
      description="第一镜安排、分段与旁白可能与当前设置不匹配，建议按新设置重写脚本。"
      action={
        <Tooltip title={reason}>
          <Button
            size="small"
            loading={regenerate.isPending}
            disabled={Boolean(reason)}
            onClick={confirm}
          >
            按新设置重写脚本
          </Button>
        </Tooltip>
      }
    />
  )
}
