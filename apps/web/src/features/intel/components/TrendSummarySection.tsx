/**
 * @file 爆款规律总结区
 * @description 在采集批次详情中按总结状态展示爆款规律总结：生成中、中断、失败与尚未生成时只显示一条提示（中断、失败可重新生成，尚未生成可手动生成），已完成时展示总结卡片并可重新总结；总结完成后会提交入库审批，审批通过才会被视频脚本参考，提示旁提供“去脚本创作”。
 */
import type { IntelCollection } from '@knowframe/shared'
import { Button, Flex, Typography } from 'antd'
import { Link } from 'react-router'
import { NoticeAlert } from '@/components/NoticeAlert'
import { VIDEO_STUDIO_URL } from '@/lib/flow-links'
import { getErrorMessage } from '@/lib/request'
import { useRetryTrendSummary } from '../api/intel.api'
import { getTrendSummaryView } from '../intel-collection'
import { TrendSummaryCard } from './TrendSummaryCard'

export function TrendSummarySection({
  collection,
}: {
  collection: IntelCollection
}): React.JSX.Element | null {
  const retry = useRetryTrendSummary()
  const { state, canRetry } = getTrendSummaryView(collection)
  if (state === 'hidden') return null

  const retryButton = (label: string): React.ReactNode =>
    canRetry && (
      <Button size="small" loading={retry.isPending} onClick={() => retry.mutate(collection.id)}>
        {label}
      </Button>
    )

  return (
    <Flex vertical gap={8}>
      <NoticeAlert
        items={[
          retry.error && { kind: 'error', title: `提交总结失败：${getErrorMessage(retry.error)}` },
          state === 'running' && {
            kind: 'progress',
            title: 'Agent 正在归纳本批次的爆款规律，完成后会提交入库审批',
          },
          state === 'interrupted' && {
            kind: 'interrupted',
            title: '爆款规律总结任务已中断',
            help: '队列中已没有对应任务，可以重新生成。',
            action: retryButton('重新生成'),
          },
          state === 'failed' && {
            kind: 'failure',
            title: `爆款规律总结生成失败：${collection.summaryError ?? '未知原因'}`,
            action: retryButton('重新生成'),
          },
          state === 'missing' && {
            kind: 'notice',
            title: '这个批次还没有爆款规律总结',
            action: retryButton('生成总结'),
          },
        ]}
      />
      {state === 'completed' && collection.trendSummary && (
        <>
          <TrendSummaryCard
            summary={collection.trendSummary}
            candidateId={collection.summaryCandidateId}
          />
          <Flex justify="space-between" align="center" gap={8} wrap>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              审批入库后，写同行业、同版位脚本时会参考这份总结。{' '}
              <Link to={VIDEO_STUDIO_URL}>去脚本创作</Link>
            </Typography.Text>
            {retryButton('重新总结')}
          </Flex>
        </>
      )}
    </Flex>
  )
}
