/**
 * @file 生成用户画像弹窗
 * @description 选择行业采集配置（可不选，生成通用画像）、版位、目标市场与内容语言（可不限），按已采集的爆款内容生成一个新的画像版本；没有内容或已在推断中时显示服务端返回的原因（409）。
 */
import { PublishMarket } from '@knowframe/shared'
import { Alert, App, Form, Modal, Select } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useGeneratePersona } from '../api/intel-social.api'
import { buildPersonaRequest, type PersonaFormValues } from '../audience-persona'
import { ANY_LANGUAGE, PLACEMENT_OPTIONS } from '../social-labels'
import { IntelTopicSelect } from './IntelTopicSelect'
import { LanguageField, MarketField } from './SearchFields'

const DEFAULT_VALUES: PersonaFormValues = { market: PublishMarket.GLOBAL, language: ANY_LANGUAGE }

interface PersonaGenerateModalProps {
  initialValues: Partial<PersonaFormValues>
  onClose: () => void
}

export function PersonaGenerateModal({
  initialValues,
  onClose,
}: PersonaGenerateModalProps): React.JSX.Element {
  const [form] = Form.useForm<PersonaFormValues>()
  const { message } = App.useApp()
  const generate = useGeneratePersona()

  const handleOk = async (): Promise<void> => {
    let values: PersonaFormValues
    try {
      values = { ...DEFAULT_VALUES, ...(await form.validateFields()) }
    } catch {
      return
    }
    const body = buildPersonaRequest(values)
    if (!body.ok) {
      message.error(body.error)
      return
    }
    try {
      await generate.mutateAsync(body.value)
      message.success('已开始生成画像')
      onClose()
    } catch {
      // 错误由 generate.error 显示在弹窗内
    }
  }

  return (
    <Modal
      open
      title="生成用户画像"
      okText="开始生成"
      confirmLoading={generate.isPending}
      onOk={() => void handleOk()}
      onCancel={onClose}
    >
      {generate.error && (
        <Alert
          type="error"
          showIcon
          title={`生成画像失败：${getErrorMessage(generate.error)}`}
          style={{ marginBottom: 16 }}
        />
      )}
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          topicId: initialValues.topicId,
          placement: initialValues.placement,
          market: initialValues.market ?? DEFAULT_VALUES.market,
          language: initialValues.language ?? DEFAULT_VALUES.language,
        }}
        disabled={generate.isPending}
      >
        <Form.Item name="topicId" label="行业采集配置" extra="不选则按全部已采集内容生成通用画像">
          <IntelTopicSelect allowClear placeholder="通用" />
        </Form.Item>
        <Form.Item
          name="placement"
          label="版位"
          rules={[{ required: true, message: '请选择版位' }]}
        >
          <Select options={PLACEMENT_OPTIONS} placeholder="选择版位" />
        </Form.Item>
        <MarketField />
        <LanguageField />
      </Form>
    </Modal>
  )
}
