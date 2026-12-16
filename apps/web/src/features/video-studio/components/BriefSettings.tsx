/**
 * @file 脚本风格及投放设置
 * @description 将脚本模式（附创作模板说明）、方向、预设、出镜角色和常用规格放在一起。外贸模式的镜头设置和询盘选项按需展开。
 */
import {
  getVideoContentTemplate,
  VIDEO_DURATION_MIN_SEC,
  VIDEO_DURATION_MAX_SEC,
  VIDEO_SEGMENT_MAX_SEC,
  videoChapterRanges,
} from '@knowframe/shared'
import { Card, Form, Segmented, Select, InputNumber, Space, Typography } from 'antd'
import { INITIAL_GENERATION_VALUES } from '../generation-form'
import {
  ASPECT_RATIO_OPTIONS,
  buildDurationOptions,
  LANGUAGE_OPTIONS,
  MARKET_OPTIONS,
  PLACEMENT_OPTION_GROUPS,
} from '../publish-options'
import {
  GENERATION_MODE_OPTIONS,
  GENERATION_MODE_TEMPLATE,
  type GenerationMode,
} from '../trade-preset-form'
import { CharacterField } from './CharacterField'
import { GenerationStyleFields } from './GenerationStyleFields'
import { PlacementTipsAlert } from './PlacementTipsAlert'
import { TradeOptionFields } from './TradeOptionFields'
import { TradeModeFields } from './TradeModeFields'

function DurationField({
  value,
  onChange,
}: {
  value?: number
  onChange?: (sec: number | null) => void
}): React.JSX.Element {
  return (
    <Space.Compact block>
      <InputNumber
        min={VIDEO_DURATION_MIN_SEC}
        max={VIDEO_DURATION_MAX_SEC}
        precision={0}
        aria-label="自定义成片时长（秒）"
        value={value}
        onChange={onChange}
        style={{ width: '100%' }}
        suffix="秒"
      />
      <Select
        aria-label="常用成片时长"
        style={{ width: 86 }}
        popupMatchSelectWidth={126}
        value={null}
        placeholder="常用"
        options={buildDurationOptions(value)}
        onChange={onChange}
      />
    </Space.Compact>
  )
}

export function BriefSettings({ mode }: { mode: GenerationMode }): React.JSX.Element {
  const placement = Form.useWatch<string>('placement') ?? INITIAL_GENERATION_VALUES.placement
  const durationSec = Form.useWatch<number>('durationSec')
  return (
    <Card
      size="small"
      title="脚本设置"
      extra={
        <Form.Item name="mode" noStyle>
          <Segmented<GenerationMode> options={GENERATION_MODE_OPTIONS} aria-label="创作模式" />
        </Form.Item>
      }
    >
      <Typography.Paragraph type="secondary">
        {getVideoContentTemplate(GENERATION_MODE_TEMPLATE[mode]).description}
      </Typography.Paragraph>
      {mode === 'trade' ? <TradeModeFields /> : <GenerationStyleFields />}
      <CharacterField />
      <div className="video-brief-specs">
        <Form.Item name="placement" label="发布平台">
          <Select
            options={PLACEMENT_OPTION_GROUPS}
            popupMatchSelectWidth={false}
            labelRender={({ label }) =>
              typeof label === 'string' ? label.replace(/（.+?）$/, '') : label
            }
          />
        </Form.Item>
        <Form.Item name="market" label="目标市场">
          <Select options={MARKET_OPTIONS} />
        </Form.Item>
        <Form.Item name="outputLanguage" label="输出语言">
          <Select options={LANGUAGE_OPTIONS} />
        </Form.Item>
      </div>
      <div className="video-brief-pair">
        <Form.Item
          name="durationSec"
          label="成片时长"
          rules={[
            {
              required: true,
              type: 'integer',
              min: VIDEO_DURATION_MIN_SEC,
              max: VIDEO_DURATION_MAX_SEC,
              message: '请输入 2–1800 秒的整数',
            },
          ]}
        >
          <DurationField />
        </Form.Item>
        <div className="video-brief-ratio">
          <PlacementTipsAlert placement={placement} />
          <Form.Item name="aspectRatio" label="画幅">
            <Select options={ASPECT_RATIO_OPTIONS} />
          </Form.Item>
        </div>
      </div>
      {durationSec > VIDEO_SEGMENT_MAX_SEC && durationSec <= VIDEO_DURATION_MAX_SEC && (
        <Typography.Paragraph type="secondary" aria-live="polite">
          {Math.floor(durationSec / 60)} 分 {durationSec % 60} 秒 · 预计{' '}
          {videoChapterRanges(durationSec).length}{' '}
          章。先写全片大纲，再逐章展开分镜。确认后按段生成，单段最长 45 秒，最后按顺序合成。
        </Typography.Paragraph>
      )}
      {mode === 'trade' && <TradeOptionFields />}
    </Card>
  )
}
