/**
 * @file 新建企业画像弹窗
 * @description 填写企业官网（可省略 https://）与给 Agent 的补充说明，提交后 Agent 异步阅读官网生成画像；同一官网已有画像（409）等服务端错误显示在弹窗内。
 */
import { ENTERPRISE_NOTE_MAX_LENGTH, type EnterpriseProfile } from '@knowframe/shared'
import { Alert, App, Form, Input, Modal } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useCreateEnterpriseProfile } from '../api/enterprise.api'
import { buildCreateProfileRequest, type CreateProfileFormValues } from '../enterprise-profile'

interface ProfileCreateModalProps {
  onClose: () => void
  onCreated: (profile: EnterpriseProfile) => void
}

export function ProfileCreateModal({
  onClose,
  onCreated,
}: ProfileCreateModalProps): React.JSX.Element {
  const [form] = Form.useForm<CreateProfileFormValues>()
  const { message } = App.useApp()
  const create = useCreateEnterpriseProfile()

  const handleOk = async (): Promise<void> => {
    let values: CreateProfileFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    const body = buildCreateProfileRequest(values)
    if (!body.ok) {
      message.error(body.error)
      return
    }
    try {
      const profile = await create.mutateAsync(body.value)
      message.success('已开始生成企业画像')
      onCreated(profile)
    } catch {
      // 服务端错误（如同一官网已有画像 409）由 create.error 显示在弹窗内
    }
  }

  return (
    <Modal
      open
      title="新建企业工作空间"
      okText="创建并进入"
      confirmLoading={create.isPending}
      onOk={() => void handleOk()}
      onCancel={onClose}
    >
      {create.error && (
        <Alert
          type="error"
          showIcon
          title={`生成失败：${getErrorMessage(create.error)}`}
          style={{ marginBottom: 16 }}
        />
      )}
      <Form form={form} layout="vertical" disabled={create.isPending}>
        <Form.Item
          name="website"
          label="企业官网"
          extra="创建后将进入新企业，Agent 会根据官网生成画像。切换前请先保存其他页面上的编辑内容。"
          rules={[{ required: true, whitespace: true, message: '请填写企业官网' }]}
        >
          <Input placeholder="如 https://dqsvalve.com/" />
        </Form.Item>
        <Form.Item name="note" label="补充说明（可选）">
          <Input.TextArea
            rows={3}
            maxLength={ENTERPRISE_NOTE_MAX_LENGTH}
            showCount
            placeholder="如：主推油气与化工行业的控制阀，想借鉴工厂实拍与选型讲解类内容"
          />
        </Form.Item>
      </Form>
    </Modal>
  )
}
