/**
 * @file 审核进行中提示
 * @description 审核排队或执行时显示进度与已用时（m:ss）：区分“排队等待队列消费者接手”与“Bot 正在检查”，超过 5 分钟仍未结束时分别给出队列未消费或执行耗时过长的针对性说明。后台审核未结束时服务端不接受重复提交，因此这里不提供重新审核按钮。
 */
import { Flex, Spin, Typography } from 'antd'
import { NoticeAlert } from '@/components/NoticeAlert'
import { useElapsedSeconds } from '../hooks/useElapsedSeconds'
import { formatElapsedClock, isReviewStuck } from '../review-loop'

interface Props {
  /** 审核提交或最近一次状态更新时间（ISO） */
  since: string | null
  /** 审核任务确实在后台队列或执行中；仅提交请求中时不计时 */
  running: boolean
  /** 任务仍在队列中等待 worker 接手（status === 'pending'） */
  queued?: boolean
}

export function ReviewRunningStatus({ since, running, queued = false }: Props): React.JSX.Element {
  const timed = running && Boolean(since)
  const seconds = useElapsedSeconds(since ?? undefined, timed)
  return (
    <Flex vertical gap={8}>
      <Flex align="center" gap={8} role="status" wrap>
        <Spin size="small" />
        <span>{queued ? '审核任务正在排队等待后台执行…' : 'Bot 正在检查素材、剧本和运镜…'}</span>
        {timed && (
          <Typography.Text type="secondary">已用时 {formatElapsedClock(seconds)}</Typography.Text>
        )}
      </Flex>
      <NoticeAlert
        items={[
          timed &&
            isReviewStuck(seconds) &&
            (queued
              ? {
                  kind: 'interrupted',
                  title: '审核长时间排队未开始，后台队列可能未运行',
                  help: '任务仍在队列等待消费者接手（例如仅启动了 dev:api 而未启动 dev:worker）。后台 worker 启动后会自动继续执行，无需重复提交。',
                }
              : {
                  kind: 'interrupted',
                  title: '审核时间较长，可能卡住',
                  help: '后台审核结束前不能重复提交。任务超时或失败后会显示原因，届时可以重新审核；也可以稍后刷新页面查看。',
                }),
        ]}
      />
    </Flex>
  )
}
