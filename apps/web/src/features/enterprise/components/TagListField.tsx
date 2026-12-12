/**
 * @file 标签式列表表单项
 * @description 企业画像与行业采集配置确认表单共用的字符串列表输入（回车或逗号分隔，不弹下拉）与 Hashtag 输入（输入后即规范化为 #正文，无效时提示）；必须放在 antd Form 内使用。
 */
import { normalizeHashtag } from '@knowframe/shared'
import { Form, Select } from 'antd'

const LIST_SEPARATORS = [',', '，', '\n']
const HASHTAG_SEPARATORS = [',', '，', ' ', '\n']

/** 输入后立即显示为 #正文；无效的原样保留，交给校验提示 */
function normalizeHashtagInput(value: unknown): unknown {
  if (!Array.isArray(value)) return value
  return value.map(item => (typeof item === 'string' ? (normalizeHashtag(item) ?? item) : item))
}

interface TagListFieldProps {
  name: string
  label: string
  max: number
  required?: boolean
  extra?: React.ReactNode
}

export function TagListField({
  name,
  label,
  max,
  required = false,
  extra,
}: TagListFieldProps): React.JSX.Element {
  return (
    <Form.Item
      name={name}
      label={label}
      extra={extra}
      rules={
        required
          ? [{ required: true, type: 'array', min: 1, message: `请至少填写一个${label}` }]
          : undefined
      }
    >
      <Select
        mode="tags"
        open={false}
        suffix={null}
        tokenSeparators={LIST_SEPARATORS}
        maxCount={max}
        placeholder={`输入后回车，最多 ${max} 个`}
      />
    </Form.Item>
  )
}

export function HashtagListField({ max }: { max: number }): React.JSX.Element {
  return (
    <Form.Item
      name="hashtags"
      label="Hashtag"
      normalize={normalizeHashtagInput}
      rules={[
        {
          validator: (_, value: string[] | undefined) => {
            const invalid = value?.find(item => normalizeHashtag(item) === null)
            return invalid === undefined
              ? Promise.resolve()
              : Promise.reject(new Error(`无效的 Hashtag：${invalid}`))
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
        placeholder={`如 #valve，可省略 #，最多 ${max} 个`}
      />
    </Form.Item>
  )
}
