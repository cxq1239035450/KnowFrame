/**
 * @file 视频剪辑工作区
 * @description 并排预览镜头和校对字幕，底部提交选定版本与原声设置。任务版本变化时由父级重新载入。
 */
import {
  ComposeVideoRequestSchema,
  type VideoGeneration,
  type VideoClip,
  type VideoEdit,
} from '@knowframe/shared'
import { Alert, App, Button, Card, Flex, Switch, Typography } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { useComposeVideo } from '../api/video-studio.api'
import { initialEdit, scriptCaptions, sourceSlots } from '../video-edit'
import { CaptionTrack } from './CaptionTrack'
import { CaptionsSwitch } from './CaptionsSwitch'
import { SilentVideoWarning } from './SilentVideoWarning'
import { EditPreview } from './EditPreview'

export function VideoEditPanel({
  generation,
  clips,
}: {
  generation: VideoGeneration
  clips: VideoClip[]
}): React.JSX.Element {
  const { message } = App.useApp()
  const compose = useComposeVideo()
  const slots = sourceSlots(generation, clips)
  const [edit, setEdit] = useState(() => initialEdit(generation, slots))
  const [position, setPosition] = useState({ index: 0, offset: 0, sequence: 0 })
  const patch = (change: Partial<VideoEdit>): void => setEdit(prev => ({ ...prev, ...change }))
  const selected = slots.map((slot, i) => slot.versions.find(v => v.id === edit.clipIds[i]))
  const hasAudio = selected.some(v => v?.audio)
  const keepAudio = hasAudio && edit.keepAudio
  const seek = (seconds: number): void => {
    const index = slots.findIndex(s => s.startSec <= seconds && seconds < s.endSec)
    const slot = slots[index]
    if (slot)
      setPosition(prev => ({ index, offset: seconds - slot.startSec, sequence: prev.sequence + 1 }))
  }
  const request = ComposeVideoRequestSchema.safeParse({
    ...edit,
    keepAudio,
    attempt: generation.attempt,
  })
  const warning =
    !slots.length || selected.some(v => !v)
      ? '请为每个镜头选择可用素材。缺少素材时，请返回生成视频补齐。'
      : edit.captions.some(r => r.endSec > generation.durationSec)
        ? '字幕超出成片时长，请调整结束时间。'
        : !request.success
          ? '请检查字幕起止时间，确保顺序正确、时长为正且互不重叠。'
          : null
  const submit = async (): Promise<void> => {
    if (warning || !request.success) return
    try {
      await compose.mutateAsync({ id: generation.id, body: request.data })
      message.success('已提交合成任务')
    } catch (error) {
      message.error(getErrorMessage(error))
    }
  }
  if (!slots.length || !slots.some(s => s.versions.length))
    return <Alert type="info" showIcon title="还没有可剪辑的镜头，请先生成镜头素材。" />
  return (
    <Flex vertical gap={16}>
      <div className="video-edit-grid">
        <Card
          size="small"
          title="镜头预览"
          extra={`${slots.length} 段 · ${generation.durationSec} 秒`}
        >
          <Flex vertical gap={12}>
            {!generation.edit && (
              <Alert
                type="info"
                showIcon
                title="这条任务没有剪辑记录，已按镜头选择最近成功的版本。请核对素材与分镜。"
              />
            )}
            <EditPreview
              key={position.sequence}
              slots={slots}
              ids={edit.clipIds}
              captions={edit.captionsEnabled ? edit.captions : []}
              audio={keepAudio}
              position={position}
              onSeek={seek}
              onSelect={(index, id) => {
                patch({ clipIds: edit.clipIds.map((old, i) => (i === index ? id : old)) })
                seek(slots[index]?.startSec ?? 0)
              }}
            />
          </Flex>
        </Card>
        <Card size="small">
          <CaptionTrack
            rows={edit.captions}
            duration={generation.durationSec}
            onChange={captions => patch({ captions })}
            onRestore={() => patch({ captions: scriptCaptions(generation.shots) })}
            onSeek={seek}
          />
        </Card>
      </div>
      <Card size="small" title="合成设置">
        <Flex vertical gap={10}>
          <div className="video-mix-controls">
            <CaptionsSwitch
              checked={edit.captionsEnabled}
              onChange={captionsEnabled => patch({ captionsEnabled })}
              hint="关闭后仍保留字幕轨，成片不显示字幕。"
            />
            <Flex align="center" gap={8}>
              <Switch
                aria-label="保留素材原声"
                checked={keepAudio}
                disabled={!hasAudio}
                onChange={value => patch({ keepAudio: value })}
              />
              保留素材原声
              {!hasAudio && <Typography.Text type="secondary">所选素材均为静音</Typography.Text>}
            </Flex>
          </div>
          <SilentVideoWarning
            audio={keepAudio}
            captionsEnabled={edit.captionsEnabled && edit.captions.some(r => !!r.caption.trim())}
          />
          {warning && <Alert type="warning" showIcon title={warning} />}
          <Flex gap={10} wrap justify="space-between" align="center">
            <Typography.Text type="secondary">
              提交后保存本次剪辑。仅使用已有镜头，不会触发付费生成。
            </Typography.Text>
            <Button
              type="primary"
              loading={compose.isPending}
              disabled={!!warning}
              onClick={submit}
            >
              {generation.renderId ? '重新合成' : '合成视频'}
            </Button>
          </Flex>
        </Flex>
      </Card>
    </Flex>
  )
}
