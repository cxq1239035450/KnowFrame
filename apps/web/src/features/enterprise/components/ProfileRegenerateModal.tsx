/**
 * @file 重新生成企业画像弹窗
 * @description 可修改给 Agent 的补充说明后重新阅读官网生成画像；生成完成前保留原内容，生成任务仍在执行（409）等服务端错误显示在弹窗内。
 */
import { ENTERPRISE_NOTE_MAX_LENGTH, type EnterpriseProfile } from '@knowframe/shared'
import { Alert, App, Form, Input, Modal } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useRegenerateEnterpriseProfile } from '../api/enterprise.api'

interface ProfileRegenerateModalProps {
  profile: EnterpriseProfile
  onClose: () => void
}

export function ProfileRegenerateModal({
  profile,
  onClose,
}: ProfileRegenerateModalProps): React.JSX.Element {
  const [form] = Form.useForm<{ note?: string }>()
  const { message } = App.useApp()
  const regenerate = useRegenerateEnterpriseProfile()

  const handleOk = async (): Promise<void> => {
    const note = form.getFieldValue('note') as string | undefined
    try {
      await regenerate.mutateAsync({ id: profile.id, body: { note: note?.trim() || null } })
      message.success('已开始重新生成企业画像')
      onClose()
    } catch {
      // 服务端错误由 regenerate.error 显示在弹窗内
    }
  }

  return (
    <Modal
      open
      title="重新生成企业画像"
      okText="重新生成"
      confirmLoading={regenerate.isPending}
      onOk={() => void handleOk()}
      onCancel={onClose}
    >
      {regenerate.error && (
        <Alert
          type="error"
          showIcon
          title={`重新生成失败：${getErrorMessage(regenerate.error)}`}
          style={{ marginBottom: 16 }}
        />
      )}
      {profile.edited && (
        <Alert
          type="warning"
          showIcon
          title="当前内容经过人工编辑，重新生成后会被 Agent 的结果替换"
          style={{ marginBottom: 16 }}
        />
      )}
      <Form
        form={form}
        layout="vertical"
        initialValues={{ note: profile.note ?? '' }}
        disabled={regenerate.isPending}
      >
        <Form.Item name="note" label="补充说明（可选）">
          <Input.TextArea rows={3} maxLength={ENTERPRISE_NOTE_MAX_LENGTH} showCount />
        </Form.Item>
      </Form>
    </Modal>
  )
}
