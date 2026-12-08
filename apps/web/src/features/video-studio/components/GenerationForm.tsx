/**
 * @file 生成素材表单
 * @description “1. 素材”：可选择行业（预填该行业的市场与语言，写脚本时优先参考该行业已审批的画像与爆款规律），选择发布平台、市场与输出语言（选投放位置时自动填入推荐时长与画幅），填写文案和/或上传参考图片，提交后创建生成任务。
 */
import { VIDEO_MAX_INPUT_TEXT, type VideoGeneration } from '@knowframe/shared'
import { App, Button, Card, Col, Form, Input, Radio, Row, Select } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useCreateVideoGeneration, useIndustryTopics } from '../api/video-studio.api'
import {
  buildGenerationFormData,
  type GenerationFormValues,
  getTopicDefaults,
  INITIAL_GENERATION_VALUES,
} from '../generation-form'
import { usePreparedImage } from '../hooks/usePreparedImage'
import {
  ASPECT_RATIO_OPTIONS,
  buildDurationOptions,
  getPlacementDefaults,
  getPlacementTips,
  LANGUAGE_OPTIONS,
  MARKET_OPTIONS,
  PLACEMENT_OPTION_GROUPS,
} from '../publish-options'
import { EngineHint } from './EngineHint'
import { ImagePicker } from './ImagePicker'
import { PlacementTipsAlert } from './PlacementTipsAlert'

export function GenerationForm({
  onCreated,
}: {
  onCreated: (generation: VideoGeneration) => void
}): React.JSX.Element {
  const [form] = Form.useForm<GenerationFormValues>()
  const placement = Form.useWatch('placement', form) ?? INITIAL_GENERATION_VALUES.placement
  const durationSec = Form.useWatch('durationSec', form)
  const { message } = App.useApp()
  const image = usePreparedImage()
  const createGeneration = useCreateVideoGeneration()
  const topics = useIndustryTopics()
  const tips = getPlacementTips(placement)
  const topicOptions = (topics.data?.items ?? []).map(topic => ({
    value: topic.id,
    label: topic.enabled ? topic.name : `${topic.name}（已停用）`,
  }))

  const handleValuesChange = (changed: Partial<GenerationFormValues>): void => {
    if (changed.topicId) {
      const topic = topics.data?.items.find(item => item.id === changed.topicId)
      if (topic) form.setFieldsValue(getTopicDefaults(topic))
    }
    if (!changed.placement) return
    const defaults = getPlacementDefaults(changed.placement)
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
    <Card title="1. 素材" size="small">
      <Form
        form={form}
        layout="vertical"
        initialValues={INITIAL_GENERATION_VALUES}
        onValuesChange={handleValuesChange}
        onFinish={handleFinish}
      >
        <Form.Item
          name="topicId"
          label="行业（可选）"
          extra="选择后优先参考该行业已审批的受众画像与爆款规律；不选只参考通用的"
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
            <Form.Item name="outputLanguage" label="输出语言" tooltip="字幕、口播和标题使用的语言">
              <Select options={LANGUAGE_OPTIONS} />
            </Form.Item>
          </Col>
        </Row>
        {tips && <PlacementTipsAlert tips={tips} />}
        <Form.Item name="inputText" label="文案（与图片至少提供一项）">
          <Input.TextArea
            rows={6}
            showCount
            maxLength={VIDEO_MAX_INPUT_TEXT}
            placeholder="例如：秋季新品焦糖燕麦拿铁上市，突出温暖、治愈的氛围"
          />
        </Form.Item>
        <Form.Item label="参考图片（可选，用于理解画面，并作为视频首帧）">
          <ImagePicker state={image} />
        </Form.Item>
        <Row gutter={12}>
          <Col span={9}>
            <Form.Item name="durationSec" label="视频时长">
              <Select options={buildDurationOptions(durationSec)} />
            </Form.Item>
          </Col>
          <Col span={15}>
            <Form.Item name="aspectRatio" label="画幅">
              <Radio.Group optionType="button" options={ASPECT_RATIO_OPTIONS} />
            </Form.Item>
          </Col>
        </Row>
        <EngineHint />
        <Button
          type="primary"
          htmlType="submit"
          loading={createGeneration.isPending}
          disabled={image.preparing}
        >
          生成脚本与提示词
        </Button>
      </Form>
    </Card>
  )
}
