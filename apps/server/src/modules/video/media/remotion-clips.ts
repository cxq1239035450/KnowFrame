/**
 * @file 生成片段的固定 Remotion 模板
 * @description 按脚本时间轴播放本地 MP4 并叠加字幕：逐镜头素材在各自的时间段内硬切播放，整段生成的素材（WHOLE_VIDEO_SHOT_INDEX）铺满全片、字幕仍按镜头时间段切换；源码由服务端固定生成，用户文案通过 JSON props 传入。
 */
import { WHOLE_VIDEO_SHOT_INDEX } from '@knowframe/shared'
import type { RemotionBrief } from './remotion-brief'
import { VideoRenderError } from './video-render.error'

const VIDEO_STYLE = "style={{ width: '100%', height: '100%', objectFit: 'cover' }}"

function captionJsx(index: number): string {
  return `
        <div style={{ position: 'absolute', left: '8%', right: '14%', bottom: '20%',
          textAlign: 'center', color: 'white', fontFamily: 'Microsoft YaHei, sans-serif',
          fontSize: Math.round(Math.min(width, height) * 0.05), lineHeight: 1.4,
          whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', textShadow: '0 2px 5px black' }}>
          <span style={{ backgroundColor: 'rgba(0,0,0,0.6)', padding: '4px 10px', boxDecorationBreak: 'clone' }}>
            {shots[${index}].caption}
          </span>
        </div>`
}

function sequenceOpen(index: number): string {
  return `
      <Sequence name="镜头 ${index + 1}" from={Math.round(shots[${index}].startSec * fps)}
        durationInFrames={Math.max(1, Math.round(shots[${index}].endSec * fps) - Math.round(shots[${index}].startSec * fps))}>`
}

function isWholeClip(brief: RemotionBrief): boolean {
  return brief.clips?.length === 1 && brief.clips[0]?.shotIndex === WHOLE_VIDEO_SHOT_INDEX
}

export function buildClipComposition(brief: RemotionBrief): string {
  const whole = isWholeClip(brief)
  if (
    !whole &&
    (brief.clips?.length !== brief.shots.length ||
      brief.clips.some((clip, index) => clip.shotIndex !== index))
  ) {
    throw new VideoRenderError('镜头素材数量或顺序与脚本不符')
  }
  const body = whole
    ? `
      <OffthreadVideo name="整段素材" src={staticFile(clips[0].filename)} muted
        ${VIDEO_STYLE} />` +
      brief.shots
        .map(
          (_, index) => `${sequenceOpen(index)}${captionJsx(index)}
      </Sequence>`,
        )
        .join('\n')
    : brief.shots
        .map(
          (_, index) => `${sequenceOpen(index)}
        <OffthreadVideo name="素材 ${index + 1}" src={staticFile(clips[${index}].filename)} muted
          ${VIDEO_STYLE} />${captionJsx(index)}
      </Sequence>`,
        )
        .join('\n')
  return `/**
 * @file 镜头视频合成组件
 * @description 使用任务快照中的本地片段与字幕，固定硬切时间轴，不调用外部服务。
 */
import type { JSX } from 'react'
import { AbsoluteFill, OffthreadVideo, Sequence, staticFile, useVideoConfig } from 'remotion'
interface Props {
  shots: { startSec: number; endSec: number; caption: string }[]
  clips: { filename: string }[]
}
export function Video({ shots, clips }: Props): JSX.Element {
  const { fps, width, height } = useVideoConfig()
  return <AbsoluteFill style={{ backgroundColor: 'black' }}>${body}
  </AbsoluteFill>
}
`
}
