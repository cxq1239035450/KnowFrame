/**
 * @file 生成素材表单
 * @description 并排组织文案、图片、企业信息与风格、投放设置。外贸与自由模式沿用同一提交表单和参数联动。
 */
import { VIDEO_MAX_INPUT_TEXT, type VideoGeneration } from '@knowframe/shared'
import { App, Button, Card, Col, Flex, Form, Input, Row, Segmented, Select } from 'antd'
import { WorkspaceProfileField } from '@/components/WorkspaceProfileField'
import { useWorkspaceReady } from '@/lib/workspace-context'
import { getErrorMessage } from '@/lib/request'
import { useCreateVideoGeneration, useIndustryTopics } from '../api/video-studio.api'
import {
  buildGenerationFormData,
  type GenerationFormValues,
  getPlacementChangeDefaults,
  getTopicDefaults,
  INITIAL_GENERATION_VALUES,
} from '../generation-form'
import { usePreparedImage } from '../hooks/usePreparedImage'
import {
  ASPECT_RATIO_OPTIONS,
  buildDurationOptions,
  getPlacementTips,
  LANGUAGE_OPTIONS,
  MARKET_OPTIONS,
  PLACEMENT_OPTION_GROUPS,
} from '../publish-options'
import {
  GENERATION_MODE_OPTIONS,
  type GenerationMode,
  getTradeSelectionPatch,
} from '../trade-preset-form'
import { EngineHint } from './EngineHint'
import { GenerationStyleFields } from './GenerationStyleFields'
import { ImagePicker } from './ImagePicker'
import { PlacementTipsAlert } from './PlacementTipsAlert'
import { TradeOptionFields } from './TradeOptionFields'
import { TradeModeFields } from './TradeModeFields'

export function GenerationForm({
  onCreated,
}: {
  onCreated: (generation: VideoGeneration) => void
}): React.JSX.Element {
  const [form] = Form.useForm<GenerationFormValues>()
  const placement = Form.useWatch('placement', form) ?? INITIAL_GENERATION_VALUES.placement
  const durationSec = Form.useWatch('durationSec', form)
  const mode = Form.useWatch('mode', form) ?? INITIAL_GENERATION_VALUES.mode
  const { message } = App.useApp()
  const ready = useWorkspaceReady()
  const image = usePreparedImage()
  const createGeneration = useCreateVideoGeneration()
  const topics = useIndustryTopics()
  const tips = getPlacementTips(placement, mode === 'trade')
  const topicOptions = (topics.data?.items ?? []).map(topic => ({
    value: topic.id,
    label: topic.enabled ? topic.name : `${topic.name}（已停用）`,
  }))

  const handleValuesChange = (changed: Partial<GenerationFormValues>): void => {
    if (changed.topicId) {
      const topic = topics.data?.items.find(item => item.id === changed.topicId)
      if (topic) form.setFieldsValue(getTopicDefaults(topic))
    }
    if (changed.presetId || changed.contentDirection) {
      form.setFieldsValue(
        getTradeSelectionPatch(changed, { presetId: form.getFieldValue('presetId') }),
      )
    }
    if (!changed.placement) return
    const defaults = getPlacementChangeDefaults(form.getFieldValue('mode'), changed.placement)
    if (defaults) form.setFieldsValue(defaults)
  }

  const handleFinish = async (values: GenerationFormValues): Promise<void> => {
    if (!values.inputText?.trim() && !image.image) {
      message.warning('请填写文案或选择一张参考图片。')
      return
    }
    try {
      const generation = await createGeneration.mutateAsync(
        buildGenerationFormData(values, image.image),
      )
      message.success('已提交，正在生成脚本与提示词')
      onCreated(generation)
    } catch (error) {
      message.error(`提交失败：${getErrorMessage(error)}`)
    }
  }

  return (
    <Form
      className="video-brief-form"
      form={form}
      layout="vertical"
      initialValues={INITIAL_GENERATION_VALUES}
      onValuesChange={handleValuesChange}
      onFinish={handleFinish}
    >
      <div className="video-brief-grid">
        <Card title="创作素材" size="small">
          <Form.Item name="mode">
            <Segmented<GenerationMode> block options={GENERATION_MODE_OPTIONS} />
          </Form.Item>
          <Form.Item name="inputText" label="文案" extra="文案和参考图片至少提供一项。">
            <Input.TextArea
              rows={5}
              showCount
              maxLength={VIDEO_MAX_INPUT_TEXT}
              placeholder="介绍产品、使用场景和要突出的卖点"
            />
          </Form.Item>
          <Form.Item label="参考图片" tooltip="可用于理解画面，也可作为首帧参考">
            <ImagePicker state={image} />
          </Form.Item>
          <Row gutter={12}>
            <Col xs={24} sm={12}>
              <WorkspaceProfileField name="enterpriseProfileId" />
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                name="topicId"
                label="行业（可选）"
                tooltip="优先参考该行业已审批的受众画像和爆款规律。留空时只参考通用信息。"
              >
                <Select
                  allowClear
                  showSearch={{ optionFilterProp: 'label' }}
                  placeholder="通用"
                  options={topicOptions}
                  loading={topics.isLoading}
                  notFoundContent={
                    topics.error ? '读取行业失败' : '还没有行业，可在情报中心“行业采集配置”中添加'
                  }
                />
              </Form.Item>
            </Col>
          </Row>
          {mode === 'trade' && <TradeOptionFields />}
        </Card>
        <Flex vertical gap={16}>
          <Card size="small" title={mode === 'trade' ? '内容预设与风格' : '创作风格'}>
            {mode === 'trade' && <TradeModeFields />}
            <GenerationStyleFields showContentStyle={mode === 'free'} />
          </Card>
          <Card size="small" title="投放设置">
            <Form.Item name="placement" label="发布平台">
              <Select options={PLACEMENT_OPTION_GROUPS} />
            </Form.Item>
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item name="market" label="目标市场">
                  <Select options={MARKET_OPTIONS} />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="outputLanguage" label="输出语言" tooltip="脚本和标题使用的语言">
                  <Select options={LANGUAGE_OPTIONS} />
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item name="durationSec" label="视频时长">
                  <Select options={buildDurationOptions(durationSec)} />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="aspectRatio" label="画幅">
                  <Select options={ASPECT_RATIO_OPTIONS} />
                </Form.Item>
              </Col>
            </Row>
            {tips && <PlacementTipsAlert tips={tips} />}
          </Card>
        </Flex>
      </div>
      <Flex className="video-submit-bar" justify="space-between" align="center" wrap gap={10}>
        <EngineHint />
        <Button
          type="primary"
          htmlType="submit"
          loading={createGeneration.isPending}
          disabled={image.preparing || !ready}
        >
          生成脚本与提示词
        </Button>
      </Flex>
    </Form>
  )
}
