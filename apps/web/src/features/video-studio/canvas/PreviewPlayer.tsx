/**
 * @file 画布合成预览播放器
 * @description 单击时间轴定位分段，按当前所选版本接续播放，字幕跟随源片段的播放时间。已合成成片自带字幕。
 */
import { ReloadOutlined, VideoCameraOutlined } from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { Button } from 'antd'
import { useRef, useState } from 'react'
import { aspectRatioCss, previewCaption, type PreviewSource } from './preview-column'

interface Props {
  source: PreviewSource
  generation: VideoGeneration
  currentSec?: number
  onPreviewSegment?: (startSec: number) => void
  onRefresh: () => void
}

export function PreviewPlayer({
  source,
  generation,
  currentSec,
  onPreviewSegment,
  onRefresh,
}: Props): React.JSX.Element {
  const [failed, setFailed] = useState<string>()
  const [playback, setPlayback] = useState<{ key: string; second: number }>()
  const [resumeAt, setResumeAt] = useState<number>()
  const advanced = useRef(false)
  const start = source.kind === 'clip' ? source.startSec : 0
  const key = `${source.url}-${currentSec}`
  const position = playback?.key === key ? playback.second : (currentSec ?? start)
  const caption = source.kind === 'render' ? null : previewCaption(generation, position)

  const advance = (): void => {
    if (
      advanced.current ||
      source.kind !== 'clip' ||
      source.nextSec === undefined ||
      !onPreviewSegment
    )
      return
    advanced.current = true
    setResumeAt(source.nextSec)
    onPreviewSegment(source.nextSec)
  }

  return (
    <div
      className="kf-preview-player"
      style={{ aspectRatio: aspectRatioCss(generation.aspectRatio) }}
    >
      {failed === source.url ? (
        <div className="kf-preview-player__empty" role="alert">
          暂时无法加载预览
          <Button
            size="small"
            icon={<ReloadOutlined />}
            onClick={() => {
              setFailed(undefined)
              onRefresh()
            }}
          >
            重试预览
          </Button>
        </div>
      ) : source.kind === 'empty' ? (
        <div className="kf-preview-player__empty">
          <VideoCameraOutlined />
          镜头生成后在这里预览
        </div>
      ) : source.kind === 'poster' ? (
        <img
          className="kf-preview-player__media"
          src={source.url}
          alt={source.label}
          onError={() => setFailed(source.url)}
        />
      ) : (
        <video
          key={key}
          className="kf-preview-player__media"
          aria-label={source.label}
          src={source.url}
          controls
          muted={source.kind === 'clip' && !source.audio}
          autoPlay={resumeAt !== undefined && currentSec === resumeAt && source.kind === 'clip'}
          playsInline
          preload="metadata"
          onError={() => setFailed(source.url)}
          onLoadedMetadata={event => {
            const video = event.currentTarget
            video.currentTime = Math.max(0, (currentSec ?? start) - start)
            advanced.current = false
          }}
          onPlay={() => setResumeAt(undefined)}
          onTimeUpdate={event => {
            if (source.kind !== 'clip') return
            const video = event.currentTarget
            const second = start + video.currentTime
            setPlayback({ key, second: Math.min(second, source.endSec - 0.001) })
            if (second >= source.endSec && !video.paused) {
              video.pause()
              advance()
            }
          }}
          onEnded={advance}
        />
      )}
      {caption && source.kind !== 'empty' && failed !== source.url && (
        <span
          className="kf-preview-player__caption"
          data-position={generation.edit?.captionPosition}
        >
          {caption}
        </span>
      )}
    </div>
  )
}
