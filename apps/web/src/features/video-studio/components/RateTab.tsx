/**
 * @file “打分”标签页
 * @description 左侧选择成片并预览，右侧填写评分人与 5 项评分；所选成片 id 由页面通过 URL 参数传入，评分人 ID 保存在本地。
 */
import { RATING_DEFAULT_RATER_ID, RATING_MAX_RATER_ID } from '@knowframe/shared'
import { Alert, Card, Col, Empty, Flex, Form, Input, Row, Select, Spin, Typography } from 'antd'
import { VideoPlayer } from '@/components/VideoPlayer'
import { formatBytes, formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { RECENT_RENDER_QUERY, useVideoRenders } from '../api/video-studio.api'
import { useRaterId } from '../hooks/useRaterId'
import { renderOptionLabel } from '../video-render'
import { RatingPanel } from './RatingPanel'

interface RateTabProps {
  renderId: string | undefined
  onSelectRender: (renderId: string | undefined) => void
}

export function RateTab({ renderId, onSelectRender }: RateTabProps): React.JSX.Element {
  const { data, isLoading, error } = useVideoRenders(RECENT_RENDER_QUERY)
  const [raterId, setRaterId] = useRaterId()
  const render = data?.items.find(item => item.id === renderId)

  return (
    <Row gutter={[16, 16]} align="top">
      <Col xs={24} lg={10}>
        <Card title="1. 选择视频" size="small">
          <Flex vertical gap={12}>
            {error && (
              <Alert type="error" showIcon title={`读取视频列表失败：${getErrorMessage(error)}`} />
            )}
            <Select
              allowClear
              showSearch={{ optionFilterProp: 'label' }}
              placeholder="请选择视频…"
              loading={isLoading}
              value={renderId}
              options={data?.items.map(item => ({
                value: item.id,
                label: renderOptionLabel(item),
              }))}
              notFoundContent="暂无已登记视频，可在“生成”页生成或在“视频列表”上传"
              onChange={value => onSelectRender(value)}
            />
            {renderId && !render && !isLoading && !error && (
              <Alert type="warning" showIcon title="该视频不在最近 100 条视频中，或已不存在" />
            )}
            {render && (
              <>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {formatBytes(render.bytes)}
                  {render.topic ? ` · 主题：${render.topic}` : ''} · 登记于{' '}
                  {formatDateTime(render.createdAt)}
                </Typography.Text>
                <VideoPlayer src={render.mediaUrl} failureHint="，仍可正常打分。" />
              </>
            )}
          </Flex>
        </Card>
      </Col>
      <Col xs={24} lg={14}>
        <Card
          title={
            <span>
              2. 五项评分{' '}
              <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 'normal' }}>
                每项 1–5 分，全部必填
              </Typography.Text>
            </span>
          }
          size="small"
        >
          <Form layout="inline" style={{ marginBottom: 8 }}>
            <Form.Item label="评分人 ID" tooltip="同一评分人对同一视频只保留一条评分">
              <Input
                key={raterId}
                defaultValue={raterId}
                placeholder={RATING_DEFAULT_RATER_ID}
                maxLength={RATING_MAX_RATER_ID}
                style={{ width: 220 }}
                onBlur={event => setRaterId(event.target.value)}
                onPressEnter={event => event.currentTarget.blur()}
              />
            </Form.Item>
          </Form>
          {isLoading && renderId && <Spin />}
          {!render && !isLoading && <Empty description="请先在左侧选择一个视频" />}
          {render && <RatingPanel renderId={render.id} raterId={raterId} />}
        </Card>
      </Col>
    </Row>
  )
}
