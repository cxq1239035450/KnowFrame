/**
 * @file 爆款规律总结区
 * @description 在采集批次详情中按总结状态展示爆款规律总结：生成中提示、任务中断或失败时显示原因并可重新生成、已完成时展示总结卡片并可重新总结、采集成功但还没有总结时可手动生成；总结完成后会提交入库审批，审批通过才会被视频脚本参考。
 */
import type { IntelCollection } from '@knowframe/shared'
import { Alert, Button, Flex, Typography } from 'antd'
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
      {retry.error && (
        <Alert type="error" showIcon title={`提交总结失败：${getErrorMessage(retry.error)}`} />
      )}
      {state === 'running' && (
        <Alert type="info" showIcon title="Agent 正在归纳本批次的爆款规律，完成后会提交入库审批" />
      )}
      {state === 'interrupted' && (
        <Alert
          type="warning"
          showIcon
          title="爆款规律总结任务已中断（队列中已没有对应任务）"
          action={retryButton('重新生成')}
        />
      )}
      {state === 'failed' && (
        <Alert
          type="warning"
          showIcon
          title={`爆款规律总结生成失败：${collection.summaryError ?? '未知原因'}`}
          action={retryButton('重新生成')}
        />
      )}
      {state === 'missing' && (
        <Alert
          type="info"
          showIcon
          title="这个批次还没有爆款规律总结"
          action={retryButton('生成总结')}
        />
      )}
      {state === 'completed' && collection.trendSummary && (
        <>
          <TrendSummaryCard
            summary={collection.trendSummary}
            candidateId={collection.summaryCandidateId}
          />
          <Flex justify="space-between" align="center">
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              审批入库后，视频工作室为同行业、同版位写脚本时会参考这份总结。
            </Typography.Text>
            {retryButton('重新总结')}
          </Flex>
        </>
      )}
    </Flex>
  )
}
