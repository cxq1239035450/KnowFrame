/**
 * @file 每日定时采集状态卡片
 * @description 展示每日定时采集是否开启、执行时间（每天固定时刻显示为中文）与时区、下次与上次执行时间、参与的启用中行业采集配置数；定时规则由服务端环境变量 INTEL_SCHEDULE_* 配置，页面只读。
 */
import { Alert, Badge, Card, Descriptions, Skeleton, Typography } from 'antd'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useIntelSchedule } from '../api/intel-social.api'
import { describeCron, describeScheduleScope } from '../intel-schedule'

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
        <Descriptions.Item label="执行时间">
          {describeCron(schedule.cron, schedule.timezone)}
        </Descriptions.Item>
        <Descriptions.Item label="参与配置">
          {describeScheduleScope(schedule.enabledTopicCount)}
        </Descriptions.Item>
        <Descriptions.Item label="下次执行">
          {schedule.enabled ? formatDateTime(schedule.nextRunAt) : '-'}
        </Descriptions.Item>
        <Descriptions.Item label="上次执行">{formatDateTime(schedule.lastRunAt)}</Descriptions.Item>
      </Descriptions>
    )
  }

  return (
    <Card size="small" title="每日定时采集">
      {body()}
      <Typography.Text type="secondary">
        每天按启用中的行业采集配置采集热点资讯与爆款内容；开关与时间通过服务端环境变量
        INTEL_SCHEDULE_* 配置。
      </Typography.Text>
    </Card>
  )
}
