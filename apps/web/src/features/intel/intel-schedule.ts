/**
 * @file 每日定时采集展示工具
 * @description 把定时采集的 cron 表达式转换为易读的中文描述：每天固定时刻（M H * * *）显示为“每天 08:00（时区）”，其他表达式原样显示；以及参与定时采集的行业采集配置数量文案；纯函数。
 */
const DAILY_CRON = /^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+\*$/

const pad = (value: number): string => String(value).padStart(2, '0')

export function describeCron(cron: string, timezone: string): string {
  const match = DAILY_CRON.exec(cron.trim())
  if (match) {
    const minute = Number(match[1])
    const hour = Number(match[2])
    if (minute <= 59 && hour <= 23) return `每天 ${pad(hour)}:${pad(minute)}（${timezone}）`
  }
  return `${cron.trim()}（${timezone}）`
}

export function describeScheduleScope(enabledTopicCount: number): string {
  return `启用中的行业采集配置 ${enabledTopicCount} 个`
}
