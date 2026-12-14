/**
 * @file 视频剪辑工作区
 * @description 组织草稿、镜头版本、字幕轨与合成。只提交当前任务的可用素材，旧版或失效版本须经用户明确选择替换。
 */
import { RedoOutlined, UndoOutlined } from '@ant-design/icons'
import {
  ComposeVideoRequestSchema,
  VideoGenerationStage,
  VideoGenerationStatus,
  type VideoGeneration,
  type VideoClip,
} from '@knowframe/shared'
import { Alert, App, Button, Card, Flex, Popconfirm, Typography } from 'antd'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { HelpTip } from '@/components/HelpTip'
import { getErrorMessage } from '@/lib/request'
import { useComposeVideo } from '../api/video-studio.api'
import { hasGeneratedScript } from '../generation-status'
import { useEditDraft } from '../hooks/useEditDraft'
import {
  composeWarning,
  initialEdit,
  previewPosition,
  repairSelection,
  scriptCaptions,
  sourceSlots,
} from '../video-edit'
import { videoWorkflowUrl } from '../video-workflow'
import { CaptionTrack } from './CaptionTrack'
import { EditOutputBar } from './EditOutputBar'
import { EditPreview } from './EditPreview'
import '../video-editing.css'

interface Props {
  generation: VideoGeneration
  clips: VideoClip[]
  onRefresh?: () => void
}

export function VideoEditPanel({ generation: g, clips, onRefresh }: Props): React.JSX.Element {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const compose = useComposeVideo()
  const submitting = useRef(false)
  const slots = sourceSlots(g, clips)
  const draft = useEditDraft(g, initialEdit(g, slots))
  const { edit, patch } = draft
  const [position, setPosition] = useState({ index: 0, offset: 0, sequence: 0, autoplay: false })
  const [activeIndex, setActiveIndex] = useState(() =>
    edit.captions.findIndex(c => c.startSec === 0),
  )
  const lastPosition = useRef(0)
  const markCue = (time: number, captions = edit.captions): void => {
    lastPosition.current = time
    setActiveIndex(captions.findIndex(row => time >= row.startSec && time < row.endSec))
  }
  const seek = (seconds: number, autoplay = false): void => {
    const next = previewPosition(slots, seconds)
    if (!next) return
    markCue(seconds)
    setPosition(prev => ({ ...next, autoplay, sequence: prev.sequence + 1 }))
  }
  const scripted = hasGeneratedScript(g)
  const goBack = (
    <Button onClick={() => void navigate(videoWorkflowUrl(scripted ? 'clips' : 'script', g.id))}>
      {scripted ? '去生成镜头' : '去编写脚本'}
    </Button>
  )

  if (!slots.some(s => s.versions.length)) {
    return (
      <Alert
        type="info"
        showIcon
        title={
          g.renderId
            ? '这版成片没有可用的原始镜头。如需重新剪辑，请先补齐素材。'
            : scripted
              ? '还没有可剪辑的镜头。请先确认素材、审核分镜并生成镜头。'
              : '先完成脚本，再生成镜头素材。'
        }
        action={goBack}
      />
    )
  }

  const selected = slots.map((slot, i) => slot.versions.find(v => v.id === edit.clipIds[i]))
  const withAudio = selected.filter(v => v?.audio).length
  const keepAudio = withAudio > 0 && edit.keepAudio
  const request = ComposeVideoRequestSchema.safeParse({ ...edit, keepAudio, attempt: g.attempt })
  const warning =
    composeWarning(edit, slots, g.durationSec) ??
    (!request.success ? '请检查素材版本和字幕时间。' : null)
  const retry =
    g.failedStage === VideoGenerationStage.COMPOSE ||
    (g.interrupted && g.status === VideoGenerationStatus.COMPOSING)
  const submit = async (): Promise<void> => {
    if (submitting.current || !request.success || warning) return
    submitting.current = true
    try {
      await compose.mutateAsync({ id: g.id, body: request.data })
      draft.clear()
      message.success('已提交合成任务')
    } catch (error) {
      message.error(getErrorMessage(error))
    } finally {
      submitting.current = false
    }
  }
  return (
    <Flex vertical gap={12} className="edit-workbench">
      <Flex align="center" wrap gap={8} justify="space-between">
        <Flex gap={6} align="center">
          <Typography.Text type="secondary" role="status">
            {draft.hint || (g.edit ? '已载入上次保存的剪辑' : '已选用最新镜头')}
          </Typography.Text>
          <HelpTip title="未合成的修改暂存在本标签页。默认选用每段最近一次成功的镜头版本，合成前请核对素材与字幕。" />
        </Flex>
        <Flex wrap gap={6}>
          <Button
            size="small"
            icon={<UndoOutlined />}
            disabled={!draft.undo || compose.isPending}
            onClick={draft.undo}
          >
            撤销
          </Button>
          <Button
            size="small"
            icon={<RedoOutlined />}
            disabled={!draft.redo || compose.isPending}
            onClick={draft.redo}
          >
            重做
          </Button>
          <Popconfirm title="放弃本次修改并重新载入镜头与字幕？" onConfirm={draft.reset}>
            <Button size="small" disabled={!draft.dirty || compose.isPending}>
              重置剪辑
            </Button>
          </Popconfirm>
        </Flex>
      </Flex>
      <div className="video-edit-grid" inert={compose.isPending}>
        <Card
          size="small"
          title="镜头预览"
          extra={`已选 ${selected.filter(Boolean).length}/${slots.length} 段`}
        >
          <EditPreview
            slots={slots}
            shots={g.shots}
            ids={edit.clipIds}
            captionPosition={edit.captionPosition}
            captions={edit.captionsEnabled ? edit.captions : []}
            audio={keepAudio}
            position={position}
            onSeek={seek}
            onPlayback={markCue}
            onRefresh={onRefresh}
            onSelect={(index, id) => {
              patch({ clipIds: edit.clipIds.map((old, i) => (i === index ? id : old)) })
              seek(slots[index]?.startSec ?? 0)
            }}
          />
        </Card>
        <Card size="small">
          <CaptionTrack
            rows={edit.captions}
            duration={g.durationSec}
            activeIndex={activeIndex}
            enabled={edit.captionsEnabled}
            onChange={captions => {
              markCue(lastPosition.current, captions)
              patch({ captions })
            }}
            onRestore={() => {
              const captions = scriptCaptions(g.shots)
              markCue(lastPosition.current, captions)
              patch({ captions })
            }}
            onSeek={seek}
          />
        </Card>
      </div>
      <EditOutputBar
        edit={edit}
        patch={patch}
        withAudio={withAudio}
        duration={g.durationSec}
        loading={compose.isPending}
        label={retry ? '重试合成' : g.renderId ? '重新合成' : '合成视频'}
        primary={retry || !g.renderId || draft.dirty}
        warning={warning}
        warningAction={
          slots.some(s => !s.versions.length) ? (
            goBack
          ) : selected.some(v => !v) ? (
            <Button onClick={() => patch({ clipIds: repairSelection(slots, edit.clipIds) })}>
              补选最新可用版本
            </Button>
          ) : undefined
        }
        submit={submit}
      />
    </Flex>
  )
}
