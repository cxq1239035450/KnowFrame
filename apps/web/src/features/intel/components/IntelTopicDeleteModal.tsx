/**
 * @file 行业采集配置删除确认弹窗
 * @description 删除前读取该配置关联的历史数据数量并说明删除的影响：配置不再出现在列表、定时采集与新建采集中，历史批次、资讯、内容与画像保留并标注“已删除”，企业画像上的关联会解除，可以同名重建；读取失败时仍允许删除。删除失败时错误显示在弹窗内，成功后通知上层。
 */
import type { IntelTopic } from '@knowframe/shared'
import { Alert, App, Modal, Skeleton, Typography } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useDeleteIntelTopic, useIntelTopicUsage } from '../api/intel-social.api'
import { describeTopicUsage } from '../intel-topic-delete'

interface IntelTopicDeleteModalProps {
  topic: IntelTopic
  onDeleted?: (topic: IntelTopic) => void
  onClose: () => void
}

export function IntelTopicDeleteModal({
  topic,
  onDeleted,
  onClose,
}: IntelTopicDeleteModalProps): React.JSX.Element {
  const { message } = App.useApp()
  const usage = useIntelTopicUsage(topic.id)
  const remove = useDeleteIntelTopic()
  const history = usage.data ? describeTopicUsage(usage.data) : null

  const confirm = async (): Promise<void> => {
    try {
      await remove.mutateAsync(topic.id)
      message.success(`已删除 ${topic.name}`)
      onDeleted?.(topic)
      onClose()
    } catch {
      // 错误由 remove.error 显示在弹窗内
    }
  }

  return (
    <Modal
      open
      title={`删除行业采集配置：${topic.name}`}
      okText="删除"
      okButtonProps={{ danger: true, disabled: usage.isLoading }}
      confirmLoading={remove.isPending}
      onOk={() => void confirm()}
      onCancel={onClose}
    >
      {remove.error && (
        <Alert
          type="error"
          showIcon
          title={`删除失败：${getErrorMessage(remove.error)}`}
          style={{ marginBottom: 12 }}
        />
      )}
      {usage.isLoading ? (
        <Skeleton active paragraph={{ rows: 2 }} title={false} />
      ) : (
        <Typography>
          <Typography.Paragraph>
            删除后这份配置不再出现在列表中，不再定时采集，也不能再按它新建采集；正在执行的采集会照常完成。
          </Typography.Paragraph>
          <Typography.Paragraph>
            {history
              ? `已关联 ${history}，这些记录会保留，所属配置显示为「${topic.name}（已删除）」。`
              : usage.error
                ? '暂时无法读取关联的历史数据，删除不会影响已有记录。'
                : '这份配置还没有关联的历史数据。'}
          </Typography.Paragraph>
          <Typography.Paragraph type="secondary">
            删除后可以用同样的名称重新创建配置。
          </Typography.Paragraph>
        </Typography>
      )}
    </Modal>
  )
}
