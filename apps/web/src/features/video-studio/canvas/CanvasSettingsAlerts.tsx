/**
 * @file 工作台镜头设置提示
 * @description 在工作台顶部集中提示镜头生成设置的问题：首帧起拍却缺少首帧图（服务端会拒绝审核与生成），以及脚本按旧设置编写。只读取任务、参考图与生成服务默认值，重写脚本由提示内的确认按钮触发。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { Alert, Flex } from 'antd'
import { useReferenceImages } from '../api/reference-images.api'
import { useVideoStudioMeta } from '../api/video-studio.api'
import { canUseFirstFrameMode } from '../reference-images'
import { currentScriptSettings } from '../script-settings'
import { ScriptSettingsAlert } from '../components/ScriptSettingsAlert'
import { guideModeState, MISSING_FIRST_FRAME_ISSUE } from '../video-clips'

export function CanvasSettingsAlerts({
  generation,
}: {
  generation: VideoGeneration
}): React.JSX.Element | null {
  const refs = useReferenceImages(generation.id)
  const meta = useVideoStudioMeta()
  if (!refs.data) return null
  const hasFirstFrame = canUseFirstFrameMode(refs.data)
  const guide = guideModeState(generation.clipGuideMode, hasFirstFrame)
  return (
    <Flex vertical gap={8}>
      {guide.missingFirstFrame && (
        <Alert
          type="error"
          showIcon
          banner
          title={guide.label}
          description={MISSING_FIRST_FRAME_ISSUE}
        />
      )}
      <ScriptSettingsAlert
        banner
        generation={generation}
        current={currentScriptSettings(generation, hasFirstFrame)}
        defaultModel={meta.data?.clipEngine?.defaultModel}
      />
    </Flex>
  )
}
