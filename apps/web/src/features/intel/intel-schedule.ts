/**
 * @file 定时采集展示工具
 * @description 行业采集配置定时设置的中文文案：频率与星期名称、执行时间可选项（每半小时一个）、配置的定时规则描述（如“每周一、三 08:00”）、定时采集内容描述，以及参与定时采集的配置数量文案；纯函数。时区由服务端 INTEL_SCHEDULE_TZ 统一决定，这里只负责展示。
 */
import { IntelScheduleFrequency, type IntelTopicScheduleFields } from '@knowframe/shared'

export const SCHEDULE_FREQUENCY_LABELS: Record<IntelScheduleFrequency, string> = {
  [IntelScheduleFrequency.DAILY]: '每天',
  [IntelScheduleFrequency.WEEKDAYS]: '工作日',
  [IntelScheduleFrequency.WEEKLY]: '每周',
  [IntelScheduleFrequency.MANUAL]: '仅手动',
}

export const SCHEDULE_FREQUENCY_OPTIONS = Object.values(IntelScheduleFrequency).map(value => ({
  value,
  label: SCHEDULE_FREQUENCY_LABELS[value],
}))

const WEEKDAY_NAMES = ['一', '二', '三', '四', '五', '六', '日'] as const

/** ISO 星期 1–7 对应的选项，1 = 周一 */
export const SCHEDULE_WEEKDAY_OPTIONS = WEEKDAY_NAMES.map((name, index) => ({
  value: index + 1,
  label: `周${name}`,
}))

const pad = (value: number): string => String(value).padStart(2, '0')

/** 执行时间的可选项：00:00 到 23:30，每半小时一个 */
export const SCHEDULE_TIME_OPTIONS = Array.from({ length: 48 }, (_, index) => {
  const time = `${pad(Math.floor(index / 2))}:${index % 2 === 0 ? '00' : '30'}`
  return { value: time, label: time }
})

function describeWeekdays(weekdays: readonly number[]): string {
  const names = [...weekdays]
    .sort((a, b) => a - b)
    .map(day => WEEKDAY_NAMES[day - 1])
    .filter(name => name !== undefined)
  return `每周${names.join('、')}`
}

/** 配置的定时规则，如“每天 08:00、20:00”“工作日 09:00”“每周一、三 08:00”“仅手动” */
export function describeTopicSchedule(
  fields: Pick<
    IntelTopicScheduleFields,
    'scheduleFrequency' | 'scheduleTimes' | 'scheduleWeekdays'
  >,
): string {
  const { scheduleFrequency: frequency } = fields
  if (frequency === IntelScheduleFrequency.MANUAL) return SCHEDULE_FREQUENCY_LABELS[frequency]
  const prefix =
    frequency === IntelScheduleFrequency.WEEKLY
      ? describeWeekdays(fields.scheduleWeekdays)
      : SCHEDULE_FREQUENCY_LABELS[frequency]
  const times = [...fields.scheduleTimes].sort().join('、')
  return times ? `${prefix} ${times}` : prefix
}

/** 定时采集的内容；两项都不采时返回“未选择” */
export function describeCollectContent(
  fields: Pick<IntelTopicScheduleFields, 'collectNews' | 'collectSocial'>,
): string {
  const parts = [fields.collectNews && '热点资讯', fields.collectSocial && '爆款内容'].filter(
    (part): part is string => Boolean(part),
  )
  return parts.length > 0 ? parts.join(' + ') : '未选择'
}

export function describeScheduleScope(scheduledTopicCount: number): string {
  return `${scheduledTopicCount} 个配置参与定时采集`
}
