/**
 * @file 三视图设定图历史版本
 * @description 弹窗以网格列出生成成功或上传过的全部设定图版本（时间倒序），标出当前选用的版本，可选用任意历史版本；设定图生成中不可切换。
 */
import { type ProductViewSet, ProductViewSource } from '@knowframe/shared'
import { Button, Card, Col, Empty, Image, Modal, Row, Tag, Typography } from 'antd'
import { formatDateTime } from '@/lib/format'
import { selectableVersions } from '../product-views'

interface ProductViewHistoryModalProps {
  set: ProductViewSet
  open: boolean
  disabled: boolean
  selectingId: string | undefined
  onSelect: (viewId: string) => void
  onClose: () => void
}

export function ProductViewHistoryModal({
  set,
  open,
  disabled,
  selectingId,
  onSelect,
  onClose,
}: ProductViewHistoryModalProps): React.JSX.Element {
  const items = selectableVersions(set)
  const currentId = set.current?.id
  return (
    <Modal open={open} title="设定图 · 历史版本" footer={null} width={960} onCancel={onClose}>
      {items.length === 0 ? (
        <Empty description="还没有可选用的设定图" />
      ) : (
        <Row gutter={[12, 12]}>
          {items.map(item => (
            <Col key={item.id} xs={24} md={12}>
              <Card
                size="small"
                cover={
                  <Image
                    src={item.imageUrl ?? undefined}
                    alt="设定图历史版本"
                    style={{ aspectRatio: '16 / 9', objectFit: 'contain' }}
                  />
                }
              >
                <Typography.Text type="secondary" style={{ display: 'block' }}>
                  {formatDateTime(item.createdAt)} ·{' '}
                  {item.source === ProductViewSource.UPLOADED ? '上传' : '生成'}
                </Typography.Text>
                {item.note && (
                  <Typography.Paragraph
                    type="secondary"
                    ellipsis={{ rows: 2 }}
                    style={{ margin: 0 }}
                  >
                    意见：{item.note}
                  </Typography.Paragraph>
                )}
                {item.id === currentId ? (
                  <Tag color="blue" style={{ marginTop: 8 }}>
                    当前选用
                  </Tag>
                ) : (
                  <Button
                    size="small"
                    style={{ marginTop: 8 }}
                    disabled={disabled}
                    loading={selectingId === item.id}
                    onClick={() => onSelect(item.id)}
                  >
                    选用
                  </Button>
                )}
              </Card>
            </Col>
          ))}
        </Row>
      )}
    </Modal>
  )
}
