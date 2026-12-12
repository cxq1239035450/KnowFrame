/**
 * @file 外贸预设选项字段
 * @description 外贸预设模式下的目标采购商、本条核心信息、结尾询盘动作，以及默认折叠的“高级设置”（呈现形式、节奏、表达语气、运镜强度）；高级设置面板强制渲染，保证折叠时字段仍随表单提交。需放在 Form 内使用。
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
import { Collapse, Form, Input, Radio, Select, Tooltip } from 'antd'

function toOptions<T extends string>(
  items: readonly VideoTradeOptionLabel<T>[],
): { value: T; label: React.ReactNode }[] {
  return items.map(item => ({
    value: item.id,
    label: <Tooltip title={item.hint}>{item.label}</Tooltip>,
  }))
}

const CTA_OPTIONS = VIDEO_INQUIRY_CTAS.map(cta => ({
  value: cta.id,
  label: (
    <Tooltip
      title={
        <>
          {cta.en}
          <br />
          {cta.zh}
        </>
      }
    >
      {cta.label}
    </Tooltip>
  ),
}))

const FORMAT_OPTIONS = VIDEO_PRIMARY_FORMATS.map(format => ({
  value: format.id,
  label: format.label,
  title: format.hint,
}))

function AdvancedFields(): React.JSX.Element {
  return (
    <>
      <Form.Item name="primaryFormat" label="呈现形式">
        <Select options={FORMAT_OPTIONS} />
      </Form.Item>
      <Form.Item name="pace" label="节奏">
        <Radio.Group optionType="button" options={toOptions(VIDEO_PACES)} />
      </Form.Item>
      <Form.Item name="tone" label="表达语气">
        <Select
          options={VIDEO_TONES.map(tone => ({
            value: tone.id,
            label: tone.label,
            title: tone.hint,
          }))}
        />
      </Form.Item>
      <Form.Item name="cameraMotion" label="运镜强度" style={{ marginBottom: 0 }}>
        <Radio.Group optionType="button" options={toOptions(VIDEO_CAMERA_MOTIONS)} />
      </Form.Item>
    </>
  )
}

export function TradeOptionFields(): React.JSX.Element {
  const ctaId = Form.useWatch<string | undefined>('ctaId')
  const cta = ctaId ? findVideoInquiryCta(ctaId) : undefined

  return (
    <>
      <Form.Item name="targetBuyer" label="目标采购商（可选）">
        <Input
          allowClear
          maxLength={VIDEO_MAX_TARGET_BUYER}
          placeholder="如北美水处理工程承包商，留空时由企业画像推断"
        />
      </Form.Item>
      <Form.Item
        name="coreMessage"
        label="本条核心信息（可选）"
        extra="请在文案或画像中提供产能、交期和认证等事实，缺失时脚本会标注【待补充】。"
      >
        <Input.TextArea
          rows={2}
          showCount
          maxLength={VIDEO_MAX_CORE_MESSAGE}
          placeholder="例如：316 不锈钢阀体，适合高氯离子水质"
        />
      </Form.Item>
      <Form.Item name="ctaId" label="结尾询盘动作" extra={cta ? `${cta.en} ${cta.zh}` : undefined}>
        <Radio.Group optionType="button" options={CTA_OPTIONS} />
      </Form.Item>
      <Collapse
        size="small"
        style={{ marginBottom: 16 }}
        items={[
          {
            key: 'advanced',
            label: '高级设置',
            forceRender: true,
            children: <AdvancedFields />,
          },
        ]}
      />
    </>
  )
}
