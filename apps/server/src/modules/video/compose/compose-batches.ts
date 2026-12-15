/**
 * @file 长片合成分批计划
 * @description 在完整校验过的分组边界切批，用绝对帧差保留总时长。跨批字幕按全片帧序号裁至各批区间，临时 MOV 用 PCM 避免分批编码 AAC 引入静音。
 */
import { VideoRenderError } from '../media/video-render.error'
import { FFMPEG_FPS } from '../media/ffmpeg-plan'
import {
  buildComposePlan,
  captionBoundaryFrame,
  type ComposePlanInput,
  type ComposePlan,
} from './compose-plan'

export function composeBatches(
  input: ComposePlanInput,
  batchSize = 20,
): Array<{ plan: ComposePlan; seconds: number }> {
  if (input.clips.length <= batchSize)
    return [{ plan: buildComposePlan(input), seconds: input.durationSec }]
  const batches: Array<{ plan: ComposePlan; seconds: number }> = []
  let next = 0
  let offset = 0
  for (let i = 0; i < input.clips.length; i += batchSize) {
    const clips = input.clips.slice(i, i + batchSize)
    const last = clips.at(-1)!
    const end = (last.shotEndIndex ?? last.shotIndex) + 1
    const until = Math.round((input.shots[end - 1]?.endSec ?? 0) * FFMPEG_FPS) / FFMPEG_FPS
    const durationSec = until - offset
    const captions = (input.captions ?? input.shots)
      .filter(c => c.endSec > offset && c.startSec < until)
      .map(c => ({
        caption: c.caption,
        startSec:
          Math.max(0, captionBoundaryFrame(c.startSec) - Math.round(offset * FFMPEG_FPS)) /
          FFMPEG_FPS,
        endSec:
          (Math.min(Math.round(until * FFMPEG_FPS), captionBoundaryFrame(c.endSec)) -
            Math.round(offset * FFMPEG_FPS)) /
          FFMPEG_FPS,
      }))
    const plan = buildComposePlan({
      ...input,
      ...(input.titleCard && {
        titleCard: {
          ...input.titleCard,
          totalDurationSec: input.titleCard.totalDurationSec ?? input.durationSec,
          offsetSec: offset,
        },
      }),
      shots: input.shots.slice(next, end),
      clips: clips.map(c => ({
        ...c,
        shotIndex: c.shotIndex - next,
        shotEndIndex: c.shotEndIndex === undefined ? undefined : c.shotEndIndex - next,
      })),
      captions,
      durationSec,
      outputPath: 'part-' + batches.length + '.mov',
    })
    plan.args.splice(plan.args.indexOf('-c:a'), 4, '-c:a', 'pcm_s16le')
    batches.push({ plan, seconds: durationSec })
    next = end
    offset = until
  }
  if (next !== input.shots.length || Math.abs(offset - input.durationSec) > 0.001)
    throw new VideoRenderError('分批素材未覆盖成片')
  return batches
}
