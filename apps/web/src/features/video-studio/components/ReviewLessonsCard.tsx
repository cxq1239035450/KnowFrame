/**
 * @file 审核经验整理卡片
 * @description 在“审核与优化”环节展示本企业审核经验的整理进度：上次整理后新增的中、高严重度问题数与自动整理阈值、最近一次整理的状态与结果，提供“立即整理”按钮（进行中或问题不足时禁用并说明原因，服务端返回 409 时提示原因）。整理结果提交入库审批，审批通过后才用于写脚本与审核。
 */
import { VIDEO_REVIEW_LESSON_STATUS_LABELS } from '@knowframe/shared'
import { App, Button, Card, Flex, Tag, Tooltip, Typography } from 'antd'
import { useNavigate } from 'react-router'
import { APPROVALS_PATH } from '@/app/navigation'
import { getErrorMessage } from '@/lib/request'
import { useReviewLessonOverview, useStartReviewLessonRun } from '../api/video-review-lessons.api'
import {
  isReviewLessonRunActive,
  reviewLessonRunBlock,
  reviewLessonRunResult,
} from '../review-lessons'

export function ReviewLessonsCard(): React.JSX.Element | null {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const overview = useReviewLessonOverview()
  const start = useStartReviewLessonRun()
  if (overview.isError) {
    return (
      <Card size="small">
        <Typography.Text type="secondary">
          审核经验概况读取失败：{getErrorMessage(overview.error)}
        </Typography.Text>
      </Card>
    )
  }
  const data = overview.data
  if (!data) return null
  const latest = data.latestRun
  const block = reviewLessonRunBlock(data)
  const result = reviewLessonRunResult(latest)

  const run = (): void => {
    start.mutate(undefined, {
      onSuccess: () => void message.success('已开始整理审核经验，完成后提交入库审批'),
      onError: error => void message.error(`整理失败：${getErrorMessage(error)}`),
    })
  }

  return (
    <Card size="small">
      <Flex vertical gap={6}>
        <Flex align="center" justify="space-between" gap={8} wrap>
          <Flex align="center" gap={8}>
            <Typography.Text strong>审核经验</Typography.Text>
            {latest && isReviewLessonRunActive(latest) && (
              <Tag color="processing">{VIDEO_REVIEW_LESSON_STATUS_LABELS[latest.status]}</Tag>
            )}
          </Flex>
          <Tooltip title={block}>
            <Button size="small" disabled={Boolean(block)} loading={start.isPending} onClick={run}>
              立即整理
            </Button>
          </Tooltip>
        </Flex>
        <Typography.Text type="secondary">
          上次整理后新增 {data.newIssueCount} 个中、高严重度问题，满 {data.threshold}{' '}
          个自动整理。归纳出的经验审批通过后，写脚本和生成前审核都会参考。
        </Typography.Text>
        {result && (
          <Flex align="center" gap={8} wrap>
            <Typography.Text type={latest?.error ? 'danger' : undefined}>{result}</Typography.Text>
            {latest && latest.candidateIds.length > 0 && (
              <Typography.Link onClick={() => void navigate(APPROVALS_PATH)}>
                去审批
              </Typography.Link>
            )}
          </Flex>
        )}
      </Flex>
    </Card>
  )
}
