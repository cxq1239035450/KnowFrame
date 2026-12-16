/**
 * @file 画布合成预览列
 * @description 展示时间轴选中的镜头或已合成文件；使用已有素材完成简单合成并下载，不在画布提供剪辑或发布操作。
 */
import { DownloadOutlined, PlayCircleOutlined, ReloadOutlined } from '@ant-design/icons'
import { useQueryClient } from '@tanstack/react-query'
import {
  VideoGenerationStage,
  VideoGenerationStatus,
  type VideoGeneration,
} from '@knowframe/shared'
import { Alert, App, Button, Popconfirm, Skeleton, Tag } from 'antd'
import { useRef } from 'react'
import { getErrorMessage } from '@/lib/request'
import { currentWorkspaceId } from '@/lib/workspace'
import { useReferenceImages } from '../api/reference-images.api'
import { useComposeVideo, useVideoClips, videoStudioKeys } from '../api/video-studio.api'
import { ASPECT_RATIO_LABELS } from '../publish-options'
import { editDraftKey, readEditDraft, sameEdit } from '../video-edit-draft'
import { buildQuickComposeBody } from './canvas-actions'
import { PreviewPlayer } from './PreviewPlayer'
import { PreviewSettings } from './PreviewSettings'
import { composeBlockedReason, previewSource } from './preview-column'
import './preview-column.css'

interface Props {
  generation: VideoGeneration
  currentSec?: number
  selectedClipIds?: string[]
  onPreviewSegment?: (startSec: number) => void
}

export function PreviewColumn({
  generation: g,
  currentSec,
  selectedClipIds,
  onPreviewSegment,
}: Props): React.JSX.Element {
  const { message } = App.useApp()
  const clips = useVideoClips(g.id, g.running, g.attempt)
  const references = useReferenceImages(g.id)
  const client = useQueryClient()
  const compose = useComposeVideo()
  const submitting = useRef(false)
  const clipList = clips.data ?? []
  const source = previewSource(g, clipList, {
    currentSec,
    selectedClipIds,
    firstFrame: references.data?.firstFrame?.imageUrl,
  })
  const quick = buildQuickComposeBody(g, clipList, selectedClipIds)
  // 合成会递增 attempt，旧轮次在本标签页的精剪草稿随即无法恢复。
  const draft =
    quick.ok && readEditDraft(editDraftKey(currentWorkspaceId(), g), quick.value.clipIds.length)
  const composing = compose.isPending || (g.running && g.status === VideoGenerationStatus.COMPOSING)
  const retry =
    !g.running &&
    (g.failedStage === VideoGenerationStage.COMPOSE ||
      (g.interrupted && g.status === VideoGenerationStatus.COMPOSING))
  const blocked = clips.isLoading
    ? '加载镜头中…'
    : clips.isError
      ? '请先刷新镜头'
      : g.scriptReview?.running
        ? '分镜审核中，请稍候'
        : draft
          ? '本标签页有未提交的剪辑草稿，请先在视频剪辑页处理'
          : (composeBlockedReason(g) ?? (quick.ok ? undefined : quick.error))
  const title = composing ? '合成中' : retry ? '重试合成' : g.renderId ? '重新合成' : '一键合成成片'

  const submit = async (): Promise<void> => {
    if (blocked || !quick.ok || composing || submitting.current) return
    submitting.current = true
    try {
      await compose.mutateAsync({ id: g.id, body: quick.value })
      message.success('已提交合成任务，完成后可在这里预览并下载。')
    } catch (err) {
      message.error(getErrorMessage(err))
    } finally {
      submitting.current = false
    }
  }

  const confirm = Boolean(g.renderId || (g.edit && quick.ok && !sameEdit(g.edit, quick.value)))
  const action = (
    <Button
      type={source.kind === 'render' ? 'default' : 'primary'}
      icon={<PlayCircleOutlined />}
      loading={composing}
      disabled={Boolean(blocked)}
      onClick={confirm ? undefined : () => void submit()}
    >
      {title}
    </Button>
  )

  return (
    <div className="kf-canvas-col kf-preview-col">
      <div className="kf-canvas-col__head">
        <h2 className="kf-canvas-col__title">
          <span>04</span>合成预览
        </h2>
        <span className="kf-canvas-col__extra">{g.durationSec} 秒</span>
      </div>
      <div className="kf-canvas-col__body">
        <section data-wire-in="col4-preview" className="kf-canvas-card">
          <div className="kf-canvas-card__head">
            <span className="kf-canvas-card__title">{ASPECT_RATIO_LABELS[g.aspectRatio]}预览</span>
            <Tag variant="filled" color={source.kind === 'render' ? 'success' : 'processing'}>
              {source.label}
            </Tag>
          </div>
          {!g.videoUrl && clips.isLoading ? (
            <Skeleton.Node active className="kf-preview-player kf-preview-player--loading" />
          ) : (
            <PreviewPlayer
              key={g.id}
              source={source}
              generation={g}
              currentSec={currentSec}
              onPreviewSegment={onPreviewSegment}
              onRefresh={() => {
                void client.invalidateQueries({ queryKey: videoStudioKeys.generation(g.id) })
                void clips.refetch()
                void references.refetch()
              }}
            />
          )}
          <PreviewSettings
            generation={g}
            keepAudio={quick.ok ? quick.value.keepAudio : undefined}
          />
          {clips.error ? (
            <Alert
              type="warning"
              showIcon
              title={getErrorMessage(clips.error)}
              action={
                <Button size="small" icon={<ReloadOutlined />} onClick={() => void clips.refetch()}>
                  重试
                </Button>
              }
            />
          ) : (
            <div className="kf-preview-status" role="status">
              {composing
                ? '正在按分段顺序合成…'
                : (blocked ??
                  (retry && g.error
                    ? g.error
                    : source.kind === 'render'
                      ? '可下载成片或按所选版本重新合成'
                      : g.videoUrl
                        ? '当前镜头需重新合成后下载'
                        : '按所选版本依次拼接，不重新生成镜头'))}
            </div>
          )}
          <div className="kf-preview-actions">
            {confirm && !blocked ? (
              <Popconfirm
                title="使用当前所选镜头重新合成？"
                description="将保存当前镜头选择和原声设置，沿用已有字幕和配乐。"
                okText="确认合成"
                cancelText="取消"
                onConfirm={submit}
              >
                {action}
              </Popconfirm>
            ) : (
              action
            )}
            {source.kind === 'render' && (
              <Button
                type="primary"
                icon={<DownloadOutlined />}
                href={source.url}
                download={`${g.title || '成片'}.mp4`}
              >
                下载成片
              </Button>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
