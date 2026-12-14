/**
 * @file 剪辑快照与脚本草稿同步
 * @description 纯函数：在同一时间轴上修改原声开关、字幕烧录开关或分镜字幕（含剧本定向优化）时，同步更新剪辑快照中未脱离原分镜的字幕与开关，同时完整保留用户在剪辑页手动拆分、改时或改写过的独立字幕。
 */
import type { VideoEdit, VideoShot } from '@knowframe/shared'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'

export function syncEditCaptions(
  captions: readonly VideoEdit['captions'][number][],
  previousShots: readonly VideoShot[],
  nextShots: readonly VideoShot[],
): VideoEdit['captions'] {
  return captions.map(cue => {
    const matchedIndex = previousShots.findIndex(
      shot =>
        shot.startSec === cue.startSec &&
        shot.endSec === cue.endSec &&
        shot.caption === cue.caption,
    )
    const nextShot = matchedIndex >= 0 ? nextShots[matchedIndex] : undefined
    if (
      nextShot &&
      nextShot.startSec === cue.startSec &&
      nextShot.endSec === cue.endSec &&
      nextShot.caption !== cue.caption
    ) {
      return { ...cue, caption: nextShot.caption }
    }
    return cue
  })
}

export function syncEditWithGenerationPatch(
  current: Pick<VideoGenerationEntity, 'edit' | 'shots' | 'clipAudio' | 'captionsEnabled'>,
  next: {
    shots?: readonly VideoShot[]
    clipAudio?: boolean
    captionsEnabled?: boolean
  },
): VideoEdit | undefined {
  const edit = current.edit
  if (!edit) return undefined
  const audioChanged =
    next.clipAudio !== undefined && next.clipAudio !== (current.clipAudio ?? false)
  const captionsToggleChanged =
    next.captionsEnabled !== undefined &&
    next.captionsEnabled !== (current.captionsEnabled ?? true)
  const nextCaptions = next.shots
    ? syncEditCaptions(edit.captions, current.shots, next.shots)
    : edit.captions
  const captionsTextChanged = nextCaptions.some((row, i) => row !== edit.captions[i])
  if (!audioChanged && !captionsToggleChanged && !captionsTextChanged) return undefined
  return {
    ...edit,
    ...(audioChanged && { keepAudio: next.clipAudio }),
    ...(captionsToggleChanged && { captionsEnabled: next.captionsEnabled }),
    ...(captionsTextChanged && { captions: nextCaptions }),
  }
}
