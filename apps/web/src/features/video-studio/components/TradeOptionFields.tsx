/**
 * @file 外贸创作高级参数
 * @description 受众、卖点、询盘及镜头风格放在同一折叠区，收起后仍登记到表单，使用当前预设的默认设置。
 */
import {
  findVideoInquiryCta,
  VIDEO_CAMERA_MOTIONS,
  VIDEO_INQUIRY_CTAS,
  VIDEO_MAX_CORE_MESSAGE,
  VIDEO_MAX_TARGET_BUYER,
  VIDEO_PACES,
  VIDEO_PRIMARY_FORMATS,
  VIDEO_TONES,
  type VideoTradeOptionLabel,
} from '@knowframe/shared'
import { Collapse, Form, Input, Select, Typography } from 'antd'
import { GenerationStyleFields } from './GenerationStyleFields'

function toOptions<T extends string>(
  items: readonly VideoTradeOptionLabel<T>[],
): { value: T; label: string; title: string }[] {
  return items.map(item => ({ value: item.id, label: item.label, title: item.hint }))
}

const CTA_OPTIONS = VIDEO_INQUIRY_CTAS.map(cta => ({
  value: cta.id,
  label: cta.label,
  title: cta.zh + ' · ' + cta.en,
}))

function AdvancedFields(): React.JSX.Element {
  const ctaId = Form.useWatch<string | undefined>('ctaId')
  const cta = ctaId ? findVideoInquiryCta(ctaId) : undefined
  return (
    <>
      <Form.Item name="targetBuyer" label="目标采购商">
        <Input
          allowClear
          maxLength={VIDEO_MAX_TARGET_BUYER}
          placeholder="如北美水处理工程承包商，留空时由企业画像推断"
        />
      </Form.Item>
      <Form.Item
        name="coreMessage"
        label="核心卖点"
        tooltip="请在文案或画像中提供产能、交期和认证等事实，缺失时脚本会标注【待补充】。"
      >
        <Input.TextArea
          rows={2}
          maxLength={VIDEO_MAX_CORE_MESSAGE}
          placeholder="如 316 不锈钢阀体，适合高氯离子水质"
        />
      </Form.Item>
      <Form.Item name="ctaId" label="结尾询盘动作" extra={cta && cta.zh + ' · ' + cta.en}>
        <Select options={CTA_OPTIONS} />
      </Form.Item>
      <GenerationStyleFields showContentStyle={false} />
      <div className="video-brief-pair">
        <Form.Item name="primaryFormat" label="呈现形式">
          <Select options={toOptions(VIDEO_PRIMARY_FORMATS)} />
        </Form.Item>
        <Form.Item name="pace" label="节奏">
          <Select options={toOptions(VIDEO_PACES)} />
        </Form.Item>
        <Form.Item name="tone" label="表达语气">
          <Select options={toOptions(VIDEO_TONES)} />
        </Form.Item>
        <Form.Item name="cameraMotion" label="运镜强度">
          <Select options={toOptions(VIDEO_CAMERA_MOTIONS)} />
        </Form.Item>
      </div>
    </>
  )
}

export function TradeOptionFields(): React.JSX.Element {
  const ctaId = Form.useWatch<string | undefined>('ctaId')
  const visualStyle = Form.useWatch<string | undefined>('visualStyle')
  const cta = ctaId && findVideoInquiryCta(ctaId)
  return (
    <Collapse
      size="small"
      items={[
        {
          key: 'advanced',
          label: '高级设置',
          extra: (
            <Typography.Text className="video-brief-advanced" type="secondary" ellipsis>
              {[visualStyle || '自动风格', cta && cta.label].filter(Boolean).join(' · ')}
            </Typography.Text>
          ),
          forceRender: true,
          children: <AdvancedFields />,
        },
      ]}
    />
  )
}
