/**
 * @file “汇总”标签页
 * @description 按成片（可选）、评分时间范围与最多条数筛选并展示评分汇总；筛选变化即重新查询，所选成片由页面通过 URL 参数传入。
 */
import { ReloadOutlined } from '@ant-design/icons'
import { RATING_SUMMARY_DEFAULT_LIMIT, RATING_SUMMARY_MAX_LIMIT } from '@knowframe/shared'
import { Alert, Button, Card, DatePicker, Flex, Form, InputNumber, Select, Spin } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import {
  RECENT_RENDER_QUERY,
  useVideoRatingSummary,
  useVideoRenders,
} from '../api/video-studio.api'
import { renderDisplayName } from '../video-render'
import { SummaryResult } from './SummaryResult'

interface SummaryTabProps {
  renderId: string | undefined
  onRenderChange: (renderId: string | undefined) => void
}

interface TimeRange {
  since?: string
  until?: string
}

export function SummaryTab({ renderId, onRenderChange }: SummaryTabProps): React.JSX.Element {
  const [range, setRange] = useState<TimeRange>({})
  const [limit, setLimit] = useState(RATING_SUMMARY_DEFAULT_LIMIT)
  const renders = useVideoRenders(RECENT_RENDER_QUERY)
  const { data, isLoading, isFetching, error, refetch } = useVideoRatingSummary({
    renderId,
    ...range,
    limit,
  })

  return (
    <Flex vertical gap={16}>
      <Card size="small">
        <Form layout="inline" style={{ rowGap: 12 }}>
          <Form.Item label="视频">
            <Select
              allowClear
              showSearch={{ optionFilterProp: 'label' }}
              placeholder="全部视频"
              style={{ width: 260 }}
              loading={renders.isLoading}
              value={renderId}
              options={renders.data?.items.map(item => ({
                value: item.id,
                label: renderDisplayName(item),
              }))}
              onChange={value => onRenderChange(value)}
            />
          </Form.Item>
          <Form.Item label="评分时间">
            <DatePicker.RangePicker
              showTime
              allowEmpty={[true, true]}
              onChange={dates =>
                setRange({ since: dates?.[0]?.toISOString(), until: dates?.[1]?.toISOString() })
              }
            />
          </Form.Item>
          <Form.Item label="最多条数">
            <InputNumber
              min={1}
              max={RATING_SUMMARY_MAX_LIMIT}
              precision={0}
              value={limit}
              onChange={value => setLimit(value ?? RATING_SUMMARY_DEFAULT_LIMIT)}
            />
          </Form.Item>
          <Form.Item>
            <Button icon={<ReloadOutlined />} loading={isFetching} onClick={() => void refetch()}>
              刷新汇总
            </Button>
          </Form.Item>
        </Form>
      </Card>
      {error && <Alert type="error" showIcon title={`汇总失败：${getErrorMessage(error)}`} />}
      {isLoading && <Spin />}
      {data && <SummaryResult summary={data} />}
    </Flex>
  )
}
