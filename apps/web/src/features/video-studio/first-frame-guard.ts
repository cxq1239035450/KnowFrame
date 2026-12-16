/**
 * @file 首帧起拍模式的第 1 段限制
 * @description 首帧起拍时第 1 段（整段生成时为全片）只向视频模型发送首帧图，三视图与参考图都会被丢弃；这里按共享分段规则找出第 1 段覆盖的分镜、列出其中已绑定的资源并提供解除绑定，供各处阻止无效的参考图绑定。纯函数。
 */
import {
  type VideoClipSplitMode,
  type VideoShotResource,
  videoClipSegments,
} from '@knowframe/shared'
import { coversShot } from './clip-segments'

type SegmentShot = Parameters<typeof videoClipSegments>[0][number]

export const FIRST_SEGMENT_REFERENCE_BLOCKED =
  '首帧起拍模式下第 1 段只使用首帧图，参考图不会生效；如需参考图请切换为参考图保持一致。'

export const FIRST_FRAME_TASK_REFERENCE_NOTE =
  '当前为首帧起拍：第 1 段只使用首帧图，这里的参考图只作用于后续分段。'

export function firstSegmentShotIndices(
  shots: readonly SegmentShot[],
  splitMode: VideoClipSplitMode,
): number[] {
  const first = videoClipSegments(shots, splitMode)[0]
  if (!first) return []
  return shots.flatMap((_, index) => (coversShot(first, index) ? [index] : []))
}

export function isFirstSegmentShot(
  shots: readonly SegmentShot[],
  splitMode: VideoClipSplitMode,
  index: number,
): boolean {
  return firstSegmentShotIndices(shots, splitMode).includes(index)
}

export interface FirstSegmentBinding {
  shotIndex: number
  names: string[]
}

export function firstSegmentBindings(
  shots: readonly (SegmentShot & { resources?: readonly VideoShotResource[] })[],
  splitMode: VideoClipSplitMode,
): FirstSegmentBinding[] {
  return firstSegmentShotIndices(shots, splitMode).flatMap(shotIndex => {
    const names = (shots[shotIndex]?.resources ?? []).map(resource => resource.name)
    return names.length ? [{ shotIndex, names }] : []
  })
}

export function describeFirstSegmentBindings(bindings: readonly FirstSegmentBinding[]): string {
  return bindings
    .map(({ shotIndex, names }) => `镜头 ${shotIndex + 1}：${names.join('、')}`)
    .join('；')
}

/** 只移除绑定关系，分镜正文中的文字保留，避免改动脚本内容 */
export function clearShotResources<T extends { resources?: readonly VideoShotResource[] }>(
  shots: readonly T[],
  indices: readonly number[],
): T[] {
  return shots.map((shot, index) => {
    if (!indices.includes(index) || !shot.resources) return shot
    const { resources: _resources, ...rest } = shot
    return rest as T
  })
}
