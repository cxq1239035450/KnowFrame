/**
 * @file 爆款内容采集表单
 * @description 可选关联一个行业采集配置（选中后预填关键词、Hashtag、版位、市场与语言，仍可修改），填写关键词与 Hashtag（至少一项）、勾选版位（默认全部）、目标市场与内容语言，发起一次爆款内容采集批次；创建成功后通知上层打开该批次。
 */
import {
  ALL_SOCIAL_PLACEMENTS,
  INTEL_MAX_KEYWORDS,
  INTEL_TOPIC_MAX_HASHTAGS,
  type IntelCollection,
  type IntelTopic,
  PublishMarket,
} from '@knowframe/shared'
import { App, Button, Col, Form, Row } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useCreateSocialCollection } from '../api/intel.api'
import { buildSocialCollectionRequest, type SocialCollectionFormValues } from '../intel-collection'
import { toTopicSearchPrefill } from '../intel-topic-form'
import { ANY_LANGUAGE } from '../social-labels'
import { IntelTopicSelect } from './IntelTopicSelect'
import {
  HashtagsField,
  KeywordsField,
  LanguageField,
  MarketField,
  PlacementsField,
} from './SearchFields'

const INITIAL_VALUES: SocialCollectionFormValues = {
  keywords: [],
  hashtags: [],
  placements: [...ALL_SOCIAL_PLACEMENTS],
  market: PublishMarket.GLOBAL,
  language: ANY_LANGUAGE,
}

export function SocialCollectionForm({
  onCreated,
}: {
  onCreated: (collection: IntelCollection) => void
}): React.JSX.Element {
  const [form] = Form.useForm<SocialCollectionFormValues>()
  const { message } = App.useApp()
  const create = useCreateSocialCollection()

  const handleTopicChange = (topic: IntelTopic | undefined): void => {
    if (!topic) return
    const prefill = toTopicSearchPrefill(topic)
    form.setFieldsValue({ ...prefill, keywords: prefill.keywords.slice(0, INTEL_MAX_KEYWORDS) })
    void form.validateFields(['hashtags'])
  }

  const handleFinish = async (values: SocialCollectionFormValues): Promise<void> => {
    const body = buildSocialCollectionRequest({ ...INITIAL_VALUES, ...values })
    if (!body.ok) {
      message.error(body.error)
      return
    }
    try {
      const collection = await create.mutateAsync(body.value)
      message.success('已开始采集爆款内容')
      form.resetFields()
      onCreated(collection)
    } catch (error) {
      message.error(`发起采集失败：${getErrorMessage(error)}`)
    }
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={INITIAL_VALUES}
      onFinish={handleFinish}
      disabled={create.isPending}
    >
      <Row gutter={16}>
        <Col xs={24} md={6}>
          <Form.Item name="topicId" label="行业采集配置" extra="可选，选中后预填下方参数">
            <IntelTopicSelect allowClear placeholder="不关联" onTopicChange={handleTopicChange} />
          </Form.Item>
        </Col>
        <Col xs={24} md={9}>
          <KeywordsField max={INTEL_MAX_KEYWORDS} extra="关键词与 Hashtag 至少填写一项" />
        </Col>
        <Col xs={24} md={9}>
          <HashtagsField max={INTEL_TOPIC_MAX_HASHTAGS} />
        </Col>
        <Col span={24}>
          <PlacementsField />
        </Col>
        <Col xs={12} md={6}>
          <MarketField />
        </Col>
        <Col xs={12} md={6}>
          <LanguageField />
        </Col>
        <Col xs={24} md={12}>
          <Form.Item label=" ">
            <Button type="primary" htmlType="submit" loading={create.isPending}>
              开始采集
            </Button>
          </Form.Item>
        </Col>
      </Row>
    </Form>
  )
}
