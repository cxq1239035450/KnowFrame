/**
 * @file 三视图设定图预览
 * @description 展示选用版本及最新进度。生成失败时保留已有图片，将面板传入的恢复操作放在错误旁，无图时不重复展示空状态。
 */
import { type ProductViewSet, ProductViewSource, ProductViewStatus } from '@knowframe/shared'
import { Alert, Empty, Flex, Image, Spin, Typography } from 'antd'
import { latestAttempt, productViewErrorMessage } from '../product-views'

export function ProductViewCard({
  set,
  children,
}: {
  set: ProductViewSet
  children?: React.ReactNode
}): React.JSX.Element {
  const { current } = set
  const latest = latestAttempt(set)
  const unfinished =
    set.running ||
    latest?.status === ProductViewStatus.PENDING ||
    latest?.status === ProductViewStatus.RUNNING
  const failed = !unfinished && latest?.status === ProductViewStatus.FAILED
  const recovery = failed && (
    <Alert
      type={current?.imageUrl ? 'warning' : 'error'}
      showIcon
      title={current?.imageUrl ? '重新生成失败，已保留当前设定图' : '三视图生成失败'}
      description={
        <Flex vertical gap={12}>
          <span>{productViewErrorMessage(latest.error)}</span>
          {children}
        </Flex>
      }
    />
  )
  if (recovery && !current?.imageUrl) return recovery

  return (
    <Flex vertical gap={8}>
      <Spin spinning={unfinished} description={current ? '正在生成新版本…' : '生成中…'}>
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
      {current?.imageUrl && (
        <Typography.Text type="secondary">
          {current.source === ProductViewSource.UPLOADED
            ? '人工上传'
            : `Agent 生成${current.engine ? ` · ${current.engine}` : ''}`}
          {current.note ? ` · 意见：${current.note}` : ''}
        </Typography.Text>
      )}
      {recovery || children}
    </Flex>
  )
}
