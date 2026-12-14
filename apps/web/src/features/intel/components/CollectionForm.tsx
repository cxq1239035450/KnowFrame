/**
 * @file 热点资讯采集表单
 * @description 可选关联一个行业采集配置（选中后预填关键词、市场与语言，仍可修改），使用当前企业画像，填写关键词（最多 10 个）、目标市场与内容语言，发起一次热点资讯采集批次（只采集行业动态）；可由上层传入初始值（立即采集、重新采集）；创建成功后通知上层打开该批次。
 */
import {
  INTEL_MAX_KEYWORDS,
  type IntelCollection,
  type IntelTopic,
  PublishMarket,
} from '@knowframe/shared'
import { App, Button, Col, Form, Row } from 'antd'
import { WorkspaceProfileField } from '@/components/WorkspaceProfileField'
import { useWorkspaceReady } from '@/lib/workspace-context'
import { getErrorMessage } from '@/lib/request'
import { useCreateIntelCollection } from '../api/intel.api'
import { buildCollectionRequest, type CollectionFormValues } from '../intel-collection'
import { toTopicSearchPrefill } from '../intel-topic-form'
import { ANY_LANGUAGE } from '../social-labels'
import { IntelTopicSelect } from './IntelTopicSelect'
import { KeywordsField, LanguageField, MarketField } from './SearchFields'

const INITIAL_VALUES: CollectionFormValues = {
  keywords: [],
  market: PublishMarket.GLOBAL,
  language: ANY_LANGUAGE,
}

export function CollectionForm({
  onCreated,
  preset,
}: {
  onCreated: (collection: IntelCollection) => void
  /** 表单初始值，如从行业采集配置或原批次带入 */
  preset?: Partial<CollectionFormValues>
}): React.JSX.Element {
  const [form] = Form.useForm<CollectionFormValues>()
  const { message } = App.useApp()
  const ready = useWorkspaceReady()
  const create = useCreateIntelCollection()

  const handleTopicChange = (topic: IntelTopic | undefined): void => {
    if (!topic) return
    const { keywords, market, language } = toTopicSearchPrefill(topic)
    form.setFieldsValue({ keywords: keywords.slice(0, INTEL_MAX_KEYWORDS), market, language })
  }

  const handleFinish = async (values: CollectionFormValues): Promise<void> => {
    const body = buildCollectionRequest({ ...INITIAL_VALUES, ...values })
    if (!body.ok) {
      message.error(body.error)
      return
    }
    try {
      const collection = await create.mutateAsync(body.value)
      message.success('已开始采集热点资讯')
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
      initialValues={{ ...INITIAL_VALUES, ...preset }}
      onFinish={handleFinish}
      disabled={create.isPending}
    >
      <Row gutter={16}>
        <Col xs={24} md={8}>
          <Form.Item name="topicId" label="行业采集配置" extra="可选，选中后预填关键词">
            <IntelTopicSelect allowClear placeholder="不关联" onTopicChange={handleTopicChange} />
          </Form.Item>
        </Col>
        <Col xs={24} md={16}>
          <KeywordsField max={INTEL_MAX_KEYWORDS} required />
        </Col>
        <Col xs={24} md={8}>
          <WorkspaceProfileField />
        </Col>
        <Col xs={12} md={6}>
          <MarketField />
        </Col>
        <Col xs={12} md={6}>
          <LanguageField />
        </Col>
        <Col xs={24} md={4}>
          <Form.Item label=" ">
            <Button
              type="primary"
              htmlType="submit"
              loading={create.isPending}
              disabled={!ready || create.isPending}
            >
              开始采集
            </Button>
          </Form.Item>
        </Col>
      </Row>
    </Form>
  )
}
