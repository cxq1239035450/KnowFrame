/**
 * @file 跳过生成前审核的确认
 * @description 提交付费生成前，尚未审核、审核已过期或结论不是通过时弹出确认：分别列出过期原因或结论、分数与最严重的几条问题，用户确认后才执行带 skipReview 的提交；取消则返回审核。弹窗在提交完成前保持加载状态。
 */
import { App, Flex, Typography } from 'antd'
import type { ReviewGatePrompt } from '../review-gate'

export type ConfirmReviewGate = (prompt: ReviewGatePrompt, accept: () => Promise<void>) => void

const TITLES: Record<ReviewGatePrompt['kind'], string> = {
  missing: '尚未完成生成前审核，跳过审核直接生成？',
  stale: '生成前审核已过期，跳过审核直接生成？',
  verdict: '生成前审核未通过，仍然生成？',
}

const LISTS: Record<ReviewGatePrompt['kind'], string> = {
  missing: '',
  stale: '审核已过期的原因：',
  verdict: '审核指出的主要问题：',
}

export function useReviewGateConfirm(): ConfirmReviewGate {
  const { modal } = App.useApp()
  return (prompt, accept) => {
    const skipping = prompt.kind !== 'verdict'
    modal.confirm({
      title: TITLES[prompt.kind],
      width: 480,
      content: (
        <Flex vertical gap={8}>
          <Typography.Text>
            {prompt.verdict === null ? (
              '当前内容还没有通过生成前审核。'
            ) : (
              <>
                审核结论：<Typography.Text strong>{prompt.verdict}</Typography.Text>
                {prompt.score !== null && `（${prompt.score} 分）`}
              </>
            )}
          </Typography.Text>
          {prompt.issues.length > 0 && (
            <>
              <Typography.Text type="secondary">{LISTS[prompt.kind]}</Typography.Text>
              <ul style={{ margin: 0, paddingInlineStart: 18 }}>
                {prompt.issues.map(issue => (
                  <li key={issue}>{issue}</li>
                ))}
                {prompt.more > 0 && <li>另有 {prompt.more} 条，见审核详情</li>}
              </ul>
            </>
          )}
          <Typography.Text type="secondary">
            {skipping
              ? '跳过审核会按当前内容调用付费视频生成，未审核的问题可能出现在成片中。'
              : '仍然生成会按当前内容调用付费视频生成，审核指出的问题可能出现在成片中。'}
          </Typography.Text>
        </Flex>
      ),
      okText: skipping ? '跳过审核，直接生成' : '仍然生成',
      cancelText: '返回审核',
      onOk: accept,
    })
  }
}
