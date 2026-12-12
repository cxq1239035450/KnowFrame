/**
 * @file 采集参数表单项
 * @description 行业采集配置与手动采集表单共用的表单项：关键词与 Hashtag（回车、逗号或空格分隔，Hashtag 输入后即规范化为 #正文，无效时提示）、按平台分组的版位复选框（默认全部）、目标市场与内容语言（含“不限”）、爆款内容检索策略；必须放在 antd Form 内使用。
 */
import {
  ALL_SOCIAL_SEARCH_STRATEGIES,
  normalizeHashtag,
  SOCIAL_SEARCH_STRATEGY_META,
  type SocialPlacement,
  type SocialSearchStrategy,
} from '@knowframe/shared'
import { Checkbox, Flex, Form, Select, Tooltip, Typography } from 'antd'
import { validateHashtags } from '../search-terms'
import { LANGUAGE_CHOICE_OPTIONS, MARKET_OPTIONS, PLACEMENT_GROUPS } from '../social-labels'

const KEYWORD_SEPARATORS = [',', '，', '\n']
const HASHTAG_SEPARATORS = [',', '，', ' ', '\n']

/** 输入后立即显示为 #正文；无效的原样保留，交给校验提示 */
function normalizeHashtagInput(value: unknown): unknown {
  if (!Array.isArray(value)) return value
  return value.map(item => (typeof item === 'string' ? (normalizeHashtag(item) ?? item) : item))
}

export function KeywordsField({
  max,
  label = '关键词',
  extra,
  required = false,
}: {
  max: number
  label?: string
  extra?: React.ReactNode
  required?: boolean
}): React.JSX.Element {
  return (
    <Form.Item
      name="keywords"
      label={label}
      extra={extra}
      rules={
        required
          ? [{ required: true, type: 'array', min: 1, message: '请至少填写一个关键词' }]
          : undefined
      }
    >
      <Select
        mode="tags"
        open={false}
        suffix={null}
        tokenSeparators={KEYWORD_SEPARATORS}
        maxCount={max}
        placeholder={`输入后回车，最多 ${max} 个`}
      />
    </Form.Item>
  )
}

export function HashtagsField({ max }: { max: number }): React.JSX.Element {
  return (
    <Form.Item
      name="hashtags"
      label="Hashtag"
      normalize={normalizeHashtagInput}
      rules={[
        {
          validator: (_, value: string[] | undefined) => {
            const error = validateHashtags(value)
            return error ? Promise.reject(new Error(error)) : Promise.resolve()
          },
        },
      ]}
    >
      <Select
        mode="tags"
        open={false}
        suffix={null}
        tokenSeparators={HASHTAG_SEPARATORS}
        maxCount={max}
        placeholder={`如 #skincare，可省略 #，最多 ${max} 个`}
      />
    </Form.Item>
  )
}

interface PlacementCheckboxesProps {
  value?: SocialPlacement[]
  onChange?: (value: SocialPlacement[]) => void
  disabled?: boolean
}

function PlacementCheckboxes({
  value,
  onChange,
  disabled,
}: PlacementCheckboxesProps): React.JSX.Element {
  return (
    <Checkbox.Group<SocialPlacement>
      value={value}
      onChange={onChange}
      disabled={disabled}
      style={{ width: '100%' }}
    >
      <Flex vertical gap={4}>
        {PLACEMENT_GROUPS.map(group => (
          <Flex key={group.platform} gap={8} align="center" wrap>
            <Typography.Text type="secondary" style={{ width: 80 }}>
              {group.label}
            </Typography.Text>
            {group.options.map(option => (
              <Checkbox key={option.value} value={option.value}>
                {option.label}
              </Checkbox>
            ))}
          </Flex>
        ))}
      </Flex>
    </Checkbox.Group>
  )
}

export function PlacementsField(): React.JSX.Element {
  return (
    <Form.Item
      name="placements"
      label="版位"
      rules={[{ required: true, type: 'array', min: 1, message: '请至少选择一个版位' }]}
    >
      <PlacementCheckboxes />
    </Form.Item>
  )
}

export function MarketField(): React.JSX.Element {
  return (
    <Form.Item name="market" label="目标市场" rules={[{ required: true, message: '请选择市场' }]}>
      <Select
        showSearch={{ optionFilterProp: 'label' }}
        options={MARKET_OPTIONS}
        style={{ minWidth: 140 }}
      />
    </Form.Item>
  )
}

export function LanguageField(): React.JSX.Element {
  return (
    <Form.Item name="language" label="内容语言" rules={[{ required: true }]}>
      <Select options={LANGUAGE_CHOICE_OPTIONS} style={{ minWidth: 140 }} />
    </Form.Item>
  )
}

/** 爆款内容检索策略：每项悬停显示说明，可以一个都不选 */
export function SearchStrategiesField({ extra }: { extra?: React.ReactNode }): React.JSX.Element {
  return (
    <Form.Item name="searchStrategies" label="检索策略" extra={extra}>
      <Checkbox.Group<SocialSearchStrategy>>
        <Flex gap={16} wrap>
          {ALL_SOCIAL_SEARCH_STRATEGIES.map(strategy => (
            <Tooltip key={strategy} title={SOCIAL_SEARCH_STRATEGY_META[strategy].description}>
              <Checkbox value={strategy}>{SOCIAL_SEARCH_STRATEGY_META[strategy].label}</Checkbox>
            </Tooltip>
          ))}
        </Flex>
      </Checkbox.Group>
    </Form.Item>
  )
}
