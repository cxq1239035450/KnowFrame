/**
 * @file 提交需求弹窗
 * @description 填写任务标题、需求描述与采集关键词并创建任务；表单规则与共享 schema 的限制保持一致。
 */
import type { CreateTaskInput, Task } from '@knowframe/shared'
import { App, Form, Input, Modal, Select } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useCreateTask } from '../api/tasks.api'

interface CreateTaskModalProps {
  open: boolean
  onClose: () => void
  onCreated: (task: Task) => void
}

export function CreateTaskModal({ open, onClose, onCreated }: CreateTaskModalProps): React.JSX.Element {
  const [form] = Form.useForm<CreateTaskInput>()
  const { message } = App.useApp()
  const createTask = useCreateTask()

  const handleOk = async (): Promise<void> => {
    const values = await form.validateFields()
    try {
      const task = await createTask.mutateAsync(values)
      message.success('任务已创建，开始采集情报')
      form.resetFields()
      onCreated(task)
    } catch (error) {
      message.error(getErrorMessage(error))
    }
  }

  return (
    <Modal
      title="提交需求"
      open={open}
      okText="创建任务"
      confirmLoading={createTask.isPending}
      onOk={handleOk}
      onCancel={onClose}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item name="title" label="任务标题" rules={[{ required: true, whitespace: true, max: 200 }]}>
          <Input placeholder="例如：新品 X1 发布宣传短片" />
        </Form.Item>
        <Form.Item name="requirement" label="需求描述" rules={[{ required: true, whitespace: true, max: 5000 }]}>
          <Input.TextArea rows={4} placeholder="目标受众、核心卖点、时长与风格要求等" />
        </Form.Item>
        <Form.Item
          name="keywords"
          label="采集关键词"
          rules={[
            { required: true, type: 'array', min: 1, max: 10, message: '请填写 1~10 个关键词' },
          ]}
        >
          <Select mode="tags" placeholder="输入后回车，例如：竞品名、行业词" tokenSeparators={[',', '，']} open={false} />
        </Form.Item>
      </Form>
    </Modal>
  )
}
