/**
 * @file 分镜保存与审核提交
 * @description 提交已校验的当前任务版本，排除生成指令。影响现有剪辑时间轴的变动需用户再次确认。
 */
import type { RenderVideoRequest, VideoGeneration } from '@knowframe/shared'
import { App } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useProductionReview } from '../api/video-studio.api'
import { changesEditTimeline } from '../production-review'

export function useReviewSubmission(
  g: VideoGeneration,
  body: RenderVideoRequest | undefined,
  afterSave: () => void,
): { pending: boolean; submit: () => Promise<void> } {
  const { message, modal } = App.useApp()
  const review = useProductionReview()
  const submitReview = async (): Promise<void> => {
    if (!body || review.isPending) return
    const submit = async (): Promise<void> => {
      try {
        const { regenerateClipIds: _, approvedNewShotIndices: _indices, ...input } = body
        await review.mutateAsync({ id: g.id, body: { ...input, attempt: g.attempt } })
        afterSave()
        message.success('分镜已保存，正在审核')
      } catch (error) {
        message.error(getErrorMessage(error))
      }
    }
    if (g.edit && changesEditTimeline(g, body)) {
      modal.confirm({
        title: '分段或时间轴已改变',
        content: '保存后将重置原剪辑的镜头选择和字幕轨。上次合成的成片仍可查看。',
        okText: '保存并审核',
        cancelText: '返回编辑',
        onOk: submit,
      })
    } else await submit()
  }
  return { pending: review.isPending, submit: submitReview }
}
