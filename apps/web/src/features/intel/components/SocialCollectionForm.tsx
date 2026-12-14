/**
 * @file 爆款内容采集表单
 * @description 可选关联一个行业采集配置（选中后预填关键词、Hashtag、版位、市场、语言、补充维度与检索策略，仍可修改），使用当前企业画像，填写关键词与 Hashtag（至少一项）、勾选版位（默认全部）、目标市场与内容语言、新内容自动拆解的补充维度（默认全部）与检索策略（默认全部），发起一次爆款内容采集批次；可由上层传入初始值（立即采集、重新采集）；创建成功后通知上层打开该批次。
 */
import {
  ALL_SOCIAL_PLACEMENTS,
  ALL_SOCIAL_SEARCH_STRATEGIES,
  ALL_VIDEO_ANALYSIS_ASPECTS,
  INTEL_MAX_KEYWORDS,
  INTEL_TOPIC_MAX_HASHTAGS,
  type IntelCollection,
  type IntelTopic,
  PublishMarket,
} from '@knowframe/shared'
import { App, Button, Col, Form, Row } from 'antd'
import {
  ANALYSIS_ASPECTS_HINT,
  AnalysisAspectsCheckbox,
} from '@/components/video-analysis/AnalysisAspectsCheckbox'
import { WorkspaceProfileField } from '@/components/WorkspaceProfileField'
import { useWorkspaceReady } from '@/lib/workspace-context'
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
  SearchStrategiesField,
} from './SearchFields'

const INITIAL_VALUES: SocialCollectionFormValues = {
  keywords: [],
  hashtags: [],
  placements: [...ALL_SOCIAL_PLACEMENTS],
  market: PublishMarket.GLOBAL,
  language: ANY_LANGUAGE,
  analysisAspects: [...ALL_VIDEO_ANALYSIS_ASPECTS],
  searchStrategies: [...ALL_SOCIAL_SEARCH_STRATEGIES],
}

export function SocialCollectionForm({
  onCreated,
  preset,
}: {
  onCreated: (collection: IntelCollection) => void
  /** 表单初始值，如从行业采集配置或原批次带入 */
  preset?: Partial<SocialCollectionFormValues>
}): React.JSX.Element {
  const [form] = Form.useForm<SocialCollectionFormValues>()
  const { message } = App.useApp()
  const ready = useWorkspaceReady()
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
      initialValues={{ ...INITIAL_VALUES, ...preset }}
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
        <Col span={24}>
          <Form.Item
            name="analysisAspects"
            label="自动拆解的补充维度"
            extra={`采集到的新内容自动拆解视频；${ANALYSIS_ASPECTS_HINT}`}
          >
            <AnalysisAspectsCheckbox />
          </Form.Item>
        </Col>
        <Col span={24}>
          <SearchStrategiesField extra="减少与以往批次重复、扩大搜索范围；选中配置时预填配置的取值" />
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
