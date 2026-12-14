/**
 * @file 行业采集配置建议确认弹窗
 * @description 读取由企业画像生成的行业采集配置建议（名称、关键词与 Hashtag 取画像中排在前面的），用户确认或修改名称、关键词与 Hashtag 后创建并关联到画像；采集范围说明收在标题旁的问号提示中。名称重复（409）等服务端错误显示在弹窗内。
 */
import {
  type CreateIntelTopicRequest,
  INTEL_TOPIC_MAX_HASHTAGS,
  INTEL_TOPIC_MAX_KEYWORDS,
  INTEL_TOPIC_MAX_NAME_LENGTH,
  type IntelTopic,
} from '@knowframe/shared'
import { Alert, App, Flex, Form, Input, Modal, Spin } from 'antd'
import { HelpTip } from '@/components/HelpTip'
import { getErrorMessage } from '@/lib/request'
import { useCreateEnterpriseTopic, useEnterpriseTopicSuggestion } from '../api/enterprise.api'
import { buildTopicRequest, type TopicFormValues, toTopicFormValues } from '../enterprise-profile'
import { HashtagListField, TagListField } from './TagListField'

const TOPIC_HELP =
  '按画像中的关键词与 Hashtag 每日采集爆款内容；采集全部版位、全球市场、不限语言，创建后可在“行业采集配置”中修改。'

interface TopicFormProps {
  profileId: string
  suggestion: CreateIntelTopicRequest
  onCreated: (topic: IntelTopic) => void
  onClose: () => void
}

function TopicForm({ profileId, suggestion, onCreated, onClose }: TopicFormProps) {
  const [form] = Form.useForm<TopicFormValues>()
  const { message } = App.useApp()
  const create = useCreateEnterpriseTopic()

  const handleOk = async (): Promise<void> => {
    let values: TopicFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    const body = buildTopicRequest(suggestion, values)
    if (!body.ok) {
      message.error(body.error)
      return
    }
    try {
      const topic = await create.mutateAsync({ id: profileId, body: body.value })
      message.success(`已创建行业采集配置：${topic.name}`)
      onCreated(topic)
    } catch {
      // 服务端错误（如名称重复 409）由 create.error 显示在弹窗内
    }
  }

  return (
    <Modal
      open
      title={
        <Flex gap={6} align="center">
          <span>由企业画像创建行业采集配置</span>
          <HelpTip title={TOPIC_HELP} />
        </Flex>
      }
      width={720}
      okText="确认创建"
      confirmLoading={create.isPending}
      onOk={() => void handleOk()}
      onCancel={onClose}
    >
      {create.error && (
        <Alert
          type="error"
          showIcon
          title={`创建失败：${getErrorMessage(create.error)}`}
          style={{ marginBottom: 16 }}
        />
      )}
      <Form
        form={form}
        layout="vertical"
        initialValues={toTopicFormValues(suggestion)}
        disabled={create.isPending}
      >
        <Form.Item
          name="name"
          label="名称"
          rules={[{ required: true, whitespace: true, message: '请填写名称' }]}
        >
          <Input maxLength={INTEL_TOPIC_MAX_NAME_LENGTH} />
        </Form.Item>
        <TagListField
          name="keywords"
          label="关键词"
          max={INTEL_TOPIC_MAX_KEYWORDS}
          extra="关键词与 Hashtag 至少填写一项"
        />
        <HashtagListField max={INTEL_TOPIC_MAX_HASHTAGS} />
      </Form>
    </Modal>
  )
}

interface ProfileTopicModalProps {
  profileId: string
  onCreated: (topic: IntelTopic) => void
  onClose: () => void
}

export function ProfileTopicModal({
  profileId,
  onCreated,
  onClose,
}: ProfileTopicModalProps): React.JSX.Element {
  const suggestion = useEnterpriseTopicSuggestion(profileId)
  if (suggestion.data) {
    return (
      <TopicForm
        profileId={profileId}
        suggestion={suggestion.data}
        onCreated={onCreated}
        onClose={onClose}
      />
    )
  }
  return (
    <Modal open title="由企业画像创建行业采集配置" footer={null} onCancel={onClose}>
      {suggestion.error ? (
        <Alert
          type="error"
          showIcon
          title={`读取配置建议失败：${getErrorMessage(suggestion.error)}`}
        />
      ) : (
        <Spin />
      )}
    </Modal>
  )
}
