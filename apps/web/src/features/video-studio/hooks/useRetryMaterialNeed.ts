/**
 * @file 单张失败 AI 素材重新生成 Hook
 * @description 为画布资产卡片、管理气泡与分镜贴身批注提供统一的单张失败素材重试能力：校验任务锁定、参考图槽位余量与目标镜头合法性；当前双审结论仍有效时先弹窗提醒重生成会使审核失效，否则一键直接投递该张图片生成任务并跟踪该项专属的加载态。
 */
import type { VideoGeneration, VideoMaterialNeed } from '@knowframe/shared'
import { App } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useGenerateMaterialNeeds, useMaterialNeeds } from '../api/material-needs.api'
import { useReferenceImages } from '../api/reference-images.api'
import { singleMaterialRetryBlock } from '../material-needs'
import { REVIEW_EXPIRY_WARNING } from '../production-review'

export interface RetryMaterialNeedController {
  retryingId: string | undefined
  blockReason: (need: Pick<VideoMaterialNeed, 'status' | 'shotIndexes'>) => string | undefined
  retry: (need: Pick<VideoMaterialNeed, 'id' | 'name' | 'status' | 'shotIndexes'>) => void
}

export function useRetryMaterialNeed(generation: VideoGeneration): RetryMaterialNeedController {
  const { message, modal } = App.useApp()
  const { data: set } = useMaterialNeeds(generation.id)
  const { data: refs } = useReferenceImages(generation.id)
  const generate = useGenerateMaterialNeeds()

  const locked = generation.running || generation.scriptReview.running
  const referenceCount = refs?.references.length ?? 0

  const retryingId =
    generate.isPending && generate.variables?.body.ids.length === 1
      ? generate.variables.body.ids[0]
      : undefined

  const blockReason = (
    need: Pick<VideoMaterialNeed, 'status' | 'shotIndexes'>,
  ): string | undefined =>
    singleMaterialRetryBlock({
      need,
      set,
      referenceCount,
      shots: generation.shots,
      locked,
    })

  const retry = (
    need: Pick<VideoMaterialNeed, 'id' | 'name' | 'status' | 'shotIndexes'>,
  ): void => {
    const blocked = blockReason(need)
    if (blocked) {
      void message.warning(blocked)
      return
    }
    const send = (): Promise<void> =>
      generate
        .mutateAsync({ generationId: generation.id, body: { ids: [need.id] } })
        .then(() => void message.success(`已重新提交「${need.name}」，生成完成后自动加入参考图`))
        .catch((error: unknown) => void message.error(getErrorMessage(error)))

    if (!generation.productionReviewCurrent) {
      void send()
      return
    }
    modal.confirm({
      title: `重新生成「${need.name}」？`,
      content: `素材拓展${REVIEW_EXPIRY_WARNING}`,
      okText: '确认重新生成',
      cancelText: '取消',
      onOk: send,
    })
  }

  return { retryingId, blockReason, retry }
}
