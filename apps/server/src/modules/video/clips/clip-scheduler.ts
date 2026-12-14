/**
 * @file 片段依赖调度器
 * @description 先恢复已有提交，再按上游素材编号调度就绪片段。失败时停止派发并等待在途请求收尾，结果始终按时间轴输出。
 */
import { VideoClipStatus } from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'

interface Step {
  id: string
  status: VideoClipStatus
  request: { previousClipId?: string }
}

export async function scheduleClips<T extends Step, R>(
  clips: readonly T[],
  parallelism: number,
  execute: (clip: T, previous: R | undefined, stopped: () => boolean) => Promise<R>,
): Promise<R[]> {
  const ready = new Map<string, R>()
  const pending: T[] = []
  const known = new Set<string>()
  for (const clip of clips) {
    const parent = clip.request.previousClipId
    if (known.has(clip.id) || (parent && !known.has(parent)))
      throw BusinessException.invalidState('片段依赖无效，请重新预览生成计划')
    known.add(clip.id)
    if (clip.status === VideoClipStatus.PENDING) pending.push(clip)
  }
  // 先确认所有历史请求的结果。即使存在与其无关的就绪分支，也不能提前付费。
  for (const clip of clips) {
    if (clip.status !== VideoClipStatus.PENDING)
      ready.set(clip.id, await execute(clip, undefined, () => false))
  }
  let failure: { error: unknown } | undefined
  const stopped = (): boolean => !!failure
  async function take(): Promise<void> {
    while (!stopped()) {
      const index = pending.findIndex(
        c => !c.request.previousClipId || ready.has(c.request.previousClipId),
      )
      if (index < 0) return
      const clip = pending.splice(index, 1)[0]!
      try {
        const parent = clip.request.previousClipId
        ready.set(clip.id, await execute(clip, parent ? ready.get(parent) : undefined, stopped))
      } catch (error) {
        failure ??= { error }
      }
    }
  }
  const count = Number.isInteger(parallelism) ? Math.min(3, Math.max(1, parallelism)) : 1
  await Promise.all(Array.from({ length: Math.min(pending.length, count) }, take))
  if (failure) throw failure.error
  if (pending.length) throw BusinessException.invalidState('有片段缺少上游素材')
  return clips.map(clip => ready.get(clip.id)!)
}
