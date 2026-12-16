/**
 * @file 角色设定表单
 * @description 填写角色名称、外观、服装、性格与说话语气，支持外部传入 Form 实例以便从参考图片识别后一键回填外观与服装。名称会原样出现在分镜画面描述里并用来绑定参考图，因此要求单行；提交前按接口规则规整与校验。
 */
import {
  CHARACTER_MAX_NAME,
  CHARACTER_MAX_TRAIT,
  type CreateCharacterRequest,
} from '@knowframe/shared'
import { App, Button, Flex, Form, type FormInstance, Input } from 'antd'
import { type CharacterFormValues, toCharacterRequest } from '@/lib/characters'

const TRAIT_FIELDS: { name: keyof CharacterFormValues; label: string; placeholder: string }[] = [
  {
    name: 'appearance',
    label: '外观',
    placeholder:
      '年龄段、性别、发型、脸型、身材等可见特征，如：三十岁左右的女性，齐肩黑发，戴细框眼镜',
  },
  {
    name: 'wardrobe',
    label: '服装',
    placeholder: '常穿的服装与配饰，如：深蓝色工装外套，胸前有企业徽标',
  },
  { name: 'personality', label: '性格', placeholder: '如：沉稳专业，讲解耐心' },
  {
    name: 'speakingTone',
    label: '说话语气',
    placeholder: '如：语速适中，用词简洁，偶尔举实际案例',
  },
]

interface CharacterInfoFormProps {
  form?: FormInstance<CharacterFormValues>
  initialValues?: CharacterFormValues
  submitText: string
  submitting: boolean
  disabled?: boolean
  headerExtra?: React.ReactNode
  onSubmit: (body: CreateCharacterRequest) => void
}

export function CharacterInfoForm({
  form: externalForm,
  initialValues,
  submitText,
  submitting,
  disabled,
  headerExtra,
  onSubmit,
}: CharacterInfoFormProps): React.JSX.Element {
  const { message } = App.useApp()
  const [internalForm] = Form.useForm<CharacterFormValues>()
  const form = externalForm ?? internalForm
  const submit = (values: CharacterFormValues): void => {
    const result = toCharacterRequest(values)
    if (result.ok) onSubmit(result.value)
    else void message.error(result.error)
  }
  return (
    <Form
      form={form}
      layout="vertical"
      disabled={disabled}
      initialValues={initialValues}
      onFinish={submit}
    >
      <Form.Item
        name="name"
        label="角色名称"
        tooltip="脚本中用这个名称指代角色，画面描述里出现该名称的分镜会自动绑定角色图片"
        rules={[{ required: true, whitespace: true, message: '请填写角色名称' }]}
      >
        <Input
          maxLength={CHARACTER_MAX_NAME}
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="如：林工程师"
        />
      </Form.Item>
      {headerExtra && <Flex style={{ marginBottom: 12 }}>{headerExtra}</Flex>}
      {TRAIT_FIELDS.map(field => (
        <Form.Item key={field.name} name={field.name} label={field.label}>
          <Input.TextArea
            autoSize={{ minRows: 2, maxRows: 5 }}
            maxLength={CHARACTER_MAX_TRAIT}
            showCount
            placeholder={field.placeholder}
          />
        </Form.Item>
      ))}
      <Button type="primary" htmlType="submit" loading={submitting}>
        {submitText}
      </Button>
    </Form>
  )
}
