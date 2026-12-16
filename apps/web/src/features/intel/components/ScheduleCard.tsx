/**
 * @file 定时采集状态卡片
 * @description 展示定时采集总开关是否开启、执行时间所用的时区、参与定时采集的配置数（已启用且不是仅手动）、最早的下次执行与上次执行时间；频率与执行时间在各行业采集配置中设置，总开关与时区由管理员配置，页面只读；说明收在标题旁的问号提示中。
 */
import { Alert, Badge, Card, Descriptions, Flex, Skeleton } from 'antd'
import { HelpTip } from '@/components/HelpTip'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useIntelSchedule } from '../api/intel-social.api'
import { describeScheduleScope } from '../intel-schedule'

export function ScheduleCard(): React.JSX.Element {
  const { data: schedule, isLoading, error } = useIntelSchedule()

  const body = (): React.ReactNode => {
    if (isLoading) return <Skeleton active paragraph={{ rows: 2 }} />
    if (!schedule) {
      return (
        <Alert type="error" showIcon title={`读取定时采集状态失败：${getErrorMessage(error)}`} />
      )
    }
    return (
      <Descriptions size="small" column={{ xs: 1, md: 2, xl: 3 }}>
        <Descriptions.Item label="状态">
          {schedule.enabled ? (
            <Badge status="success" text="已开启" />
          ) : (
            <Badge status="default" text="未开启" />
          )}
        </Descriptions.Item>
        <Descriptions.Item label="时区">{schedule.timezone}</Descriptions.Item>
        <Descriptions.Item label="参与配置">
          {describeScheduleScope(schedule.scheduledTopicCount)}
        </Descriptions.Item>
        <Descriptions.Item label="下次执行">
          {schedule.enabled ? formatDateTime(schedule.nextRunAt) : '-'}
        </Descriptions.Item>
        <Descriptions.Item label="上次执行">{formatDateTime(schedule.lastRunAt)}</Descriptions.Item>
      </Descriptions>
    )
  }

  return (
    <Card
      size="small"
      title={
        <Flex gap={6} align="center">
          <span>定时采集</span>
          <HelpTip title="按各行业采集配置设置的频率、执行时间与采集内容自动采集，在配置的编辑弹窗中修改；总开关与时区由管理员配置。" />
        </Flex>
      }
    >
      {body()}
    </Card>
  )
}
