/**
 * @file 行业采集配置的定时设置字段
 * @description 编辑弹窗中的定时采集设置：频率（每天 / 工作日 / 每周 / 仅手动）、每天最多 3 个执行时间（每半小时可选）、每周频率下的执行日，以及定时采集的内容（热点资讯、爆款内容）；时区读取定时采集状态里的 INTEL_SCHEDULE_TZ 只作提示。仅手动时隐藏其余设置但保留已填的值，完整性由表单转换函数校验。
 */
import { INTEL_TOPIC_MAX_SCHEDULE_TIMES, IntelScheduleFrequency } from '@knowframe/shared'
import { Checkbox, Flex, Form, Segmented, Select } from 'antd'
import { useIntelSchedule } from '../api/intel-social.api'
import type { IntelTopicFormValues } from '../intel-topic-form'
import {
  SCHEDULE_FREQUENCY_OPTIONS,
  SCHEDULE_TIME_OPTIONS,
  SCHEDULE_WEEKDAY_OPTIONS,
} from '../intel-schedule'

export function TopicScheduleFields(): React.JSX.Element {
  const form = Form.useFormInstance<IntelTopicFormValues>()
  const frequency = Form.useWatch('scheduleFrequency', form)
  const { data: schedule } = useIntelSchedule()
  const manual = frequency === IntelScheduleFrequency.MANUAL
  const timezone = schedule ? `（${schedule.timezone}）` : ''

  return (
    <>
      <Form.Item
        name="scheduleFrequency"
        label="定时采集"
        extra={
          manual
            ? '不参与定时采集，只在需要时手动“立即采集”'
            : schedule && !schedule.enabled
              ? '定时采集总开关未开启，设置会保存但暂不执行'
              : undefined
        }
      >
        <Segmented<IntelScheduleFrequency> options={SCHEDULE_FREQUENCY_OPTIONS} />
      </Form.Item>
      {!manual && (
        <>
          {frequency === IntelScheduleFrequency.WEEKLY && (
            <Form.Item name="scheduleWeekdays" label="执行日">
              <Checkbox.Group options={SCHEDULE_WEEKDAY_OPTIONS} />
            </Form.Item>
          )}
          <Form.Item
            name="scheduleTimes"
            label="执行时间"
            extra={`每天最多 ${INTEL_TOPIC_MAX_SCHEDULE_TIMES} 个时间${timezone}`}
          >
            <Select
              mode="multiple"
              maxCount={INTEL_TOPIC_MAX_SCHEDULE_TIMES}
              options={SCHEDULE_TIME_OPTIONS}
              placeholder="选择执行时间"
              style={{ maxWidth: 360 }}
            />
          </Form.Item>
          <Form.Item label="采集内容" required>
            <Flex gap={16}>
              <Form.Item name="collectNews" valuePropName="checked" noStyle>
                <Checkbox>热点资讯</Checkbox>
              </Form.Item>
              <Form.Item name="collectSocial" valuePropName="checked" noStyle>
                <Checkbox>爆款内容</Checkbox>
              </Form.Item>
            </Flex>
          </Form.Item>
        </>
      )}
    </>
  )
}
