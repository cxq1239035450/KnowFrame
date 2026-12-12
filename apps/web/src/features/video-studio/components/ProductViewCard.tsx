/**
 * @file 三视图设定图预览
 * @description 展示当前选用的三视图设定图（一张宽图包含正面、侧面、背面，保持原始比例并可点击放大）、来源与修改意见，以及最新一个版本的生成进度与失败原因；不负责任何操作按钮。
 */
import { type ProductViewSet, ProductViewSource, ProductViewStatus } from '@knowframe/shared'
import { Alert, Empty, Flex, Image, Spin, Typography } from 'antd'
import { latestAttempt } from '../product-views'

export function ProductViewCard({ set }: { set: ProductViewSet }): React.JSX.Element {
  const { current } = set
  const latest = latestAttempt(set)
  const unfinished =
    set.running ||
    latest?.status === ProductViewStatus.PENDING ||
    latest?.status === ProductViewStatus.RUNNING
  const failed = latest?.status === ProductViewStatus.FAILED ? latest : null

  return (
    <Flex vertical gap={8}>
      <Spin spinning={unfinished} tip={current ? '正在生成新版本…' : '生成中…'}>
        <Flex
          align="center"
          justify="center"
          style={{
            minHeight: 240,
            padding: 8,
            borderRadius: 8,
            background: 'var(--ant-color-fill-quaternary)',
          }}
        >
          {current?.imageUrl ? (
            <Image
              src={current.imageUrl}
              alt="产品三视图设定图"
              style={{ maxWidth: '100%', maxHeight: 480, objectFit: 'contain' }}
            />
          ) : (
            !unfinished && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无设定图" />
          )}
        </Flex>
      </Spin>
      {current && (
        <Typography.Text type="secondary">
          {current.source === ProductViewSource.UPLOADED
            ? '人工上传'
            : `Agent 生成${current.engine ? ` · ${current.engine}` : ''}`}
          {current.note ? ` · 意见：${current.note}` : ''}
        </Typography.Text>
      )}
      {failed?.error && (
        <Alert
          type="error"
          showIcon
          title={current ? `最近一次重新生成失败：${failed.error}` : `生成失败：${failed.error}`}
        />
      )}
    </Flex>
  )
}
