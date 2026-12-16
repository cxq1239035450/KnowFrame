/**
 * @file 行业采集配置编辑弹窗
 * @description 新增或修改行业采集配置：名称、关键词、Hashtag（输入后规范化，无效时提示）、按平台分组的版位（默认全部）、目标市场、内容语言（可不限）、启用状态、定时采集设置（频率、执行时间、执行日与采集内容，默认每天 08:00 采集全部内容）、新采集内容自动拆解的补充维度（默认全部）与爆款内容检索策略（默认全部）；提交前在前端校验（至少一个关键词或 Hashtag、定时设置完整），服务端错误（如名称重复 409）显示在弹窗内；保存成功后把配置交给上层（用于提示立即采集）。
 */
import {
  INTEL_TOPIC_MAX_HASHTAGS,
  INTEL_TOPIC_MAX_KEYWORDS,
  INTEL_TOPIC_MAX_NAME_LENGTH,
  type IntelTopic,
} from '@knowframe/shared'
import { Alert, App, Col, Form, Input, Modal, Row, Switch } from 'antd'
import {
  ANALYSIS_ASPECTS_HINT,
  AnalysisAspectsCheckbox,
} from '@/components/video-analysis/AnalysisAspectsCheckbox'
import { getErrorMessage } from '@/lib/request'
import { useCreateIntelTopic, useUpdateIntelTopic } from '../api/intel-social.api'
import {
  buildCreateIntelTopicRequest,
  buildUpdateIntelTopicRequest,
  EMPTY_INTEL_TOPIC_FORM,
  type IntelTopicFormValues,
  toIntelTopicFormValues,
} from '../intel-topic-form'
import {
  HashtagsField,
  KeywordsField,
  LanguageField,
  MarketField,
  PlacementsField,
  SearchStrategiesField,
} from './SearchFields'
import { TopicScheduleFields } from './TopicScheduleFields'

interface IntelTopicModalProps {
  /** 修改的配置；未提供时为新增 */
  topic?: IntelTopic
  /** 保存成功后回传服务端返回的配置 */
  onSaved?: (topic: IntelTopic) => void
  onClose: () => void
}

export function IntelTopicModal({
  topic,
  onSaved,
  onClose,
}: IntelTopicModalProps): React.JSX.Element {
  const [form] = Form.useForm<IntelTopicFormValues>()
  const { message } = App.useApp()
  const create = useCreateIntelTopic()
  const update = useUpdateIntelTopic()
  const mutation = topic ? update : create

  /** 返回 undefined 表示前端校验未通过，已提示原因 */
  const submit = async (values: IntelTopicFormValues): Promise<IntelTopic | undefined> => {
    if (topic) {
      const body = buildUpdateIntelTopicRequest(values)
      if (!body.ok) {
        message.error(body.error)
        return undefined
      }
      return update.mutateAsync({ id: topic.id, body: body.value })
    }
    const body = buildCreateIntelTopicRequest(values)
    if (!body.ok) {
      message.error(body.error)
      return undefined
    }
    return create.mutateAsync(body.value)
  }

  const handleOk = async (): Promise<void> => {
    let values: IntelTopicFormValues
    try {
      values = { ...EMPTY_INTEL_TOPIC_FORM, ...(await form.validateFields()) }
    } catch {
      return
    }
    try {
      const saved = await submit(values)
      if (!saved) return
      message.success(topic ? '已保存行业采集配置' : '已新增行业采集配置')
      onSaved?.(saved)
      onClose()
    } catch {
      // 服务端错误（如名称重复 409）由 mutation.error 显示在弹窗内
    }
  }

  return (
    <Modal
      open
      title={topic ? `编辑行业采集配置：${topic.name}` : '新增行业采集配置'}
      width={760}
      okText="保存"
      confirmLoading={mutation.isPending}
      onOk={() => void handleOk()}
      onCancel={onClose}
    >
      {mutation.error && (
        <Alert
          type="error"
          showIcon
          title={`保存失败：${getErrorMessage(mutation.error)}`}
          style={{ marginBottom: 16 }}
        />
      )}
      <Form
        form={form}
        layout="vertical"
        initialValues={topic ? toIntelTopicFormValues(topic) : EMPTY_INTEL_TOPIC_FORM}
        disabled={mutation.isPending}
      >
        <Form.Item
          name="name"
          label="名称"
          rules={[{ required: true, whitespace: true, message: '请填写名称' }]}
        >
          <Input placeholder="如：美妆护肤" maxLength={INTEL_TOPIC_MAX_NAME_LENGTH} />
        </Form.Item>
        <KeywordsField
          max={INTEL_TOPIC_MAX_KEYWORDS}
          extra="用于检索热点资讯与爆款内容；关键词与 Hashtag 至少填写一项"
        />
        <HashtagsField max={INTEL_TOPIC_MAX_HASHTAGS} />
        <PlacementsField />
        <Row gutter={16}>
          <Col span={9}>
            <MarketField />
          </Col>
          <Col span={9}>
            <LanguageField />
          </Col>
          <Col span={6}>
            <Form.Item
              name="enabled"
              label="启用"
              valuePropName="checked"
              tooltip="停用后不参与定时采集"
            >
              <Switch />
            </Form.Item>
          </Col>
        </Row>
        <TopicScheduleFields />
        <Form.Item
          name="analysisAspects"
          label="自动拆解的补充维度"
          extra={`新采集到的爆款内容自动拆解视频；${ANALYSIS_ASPECTS_HINT}`}
        >
          <AnalysisAspectsCheckbox />
        </Form.Item>
        <SearchStrategiesField extra="爆款内容采集默认使用的检索策略，减少与以往批次重复、扩大搜索范围；手动采集时可以改选" />
      </Form>
    </Modal>
  )
}
