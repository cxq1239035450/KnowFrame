/**
 * @file 全局拍摄设定面板
 * @description 对全部片段应用同一份拍摄约束。可在当前浏览器内按工作空间复用一份风格模板，不保存素材或访问凭证。
 */
import { VIDEO_MAX_PROMPT } from '@knowframe/shared'
import { App, Button, Drawer, Flex, Input, Typography } from 'antd'
import { useState } from 'react'
import { workspaceStorageKey } from '@/lib/workspace'
import {
  applyDirection,
  productDirection,
  directionFields,
  DirectionSchema,
  readDirection,
  type Direction,
} from '@knowframe/shared'

interface Props {
  prompt: string
  disabled: boolean
  onApply: (prompt: string) => void
}
const examples = [
  '主体颜色、材质、服饰或结构',
  '背景设备、主体位置和空间关系',
  '正面慢推，运动方向一致',
  '冷白顶光，低饱和钢蓝色调',
  '保留环境音，动作声与画面同步',
  '避免改变结构或新增部件',
]
export function GlobalDirection({ prompt, disabled, onApply }: Props): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState<Direction>({})
  const { message } = App.useApp()
  const key = workspaceStorageKey('knowframe.video-direction')
  const next = applyDirection(prompt, value)
  const count = Object.keys(readDirection(prompt)).length
  return (
    <>
      <Button
        disabled={disabled}
        onClick={() => {
          setValue(readDirection(prompt))
          setOpen(true)
        }}
      >
        全局拍摄设定{count ? ' · ' + count + ' 项' : ''}
      </Button>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="全局拍摄设定"
        size={470}
        extra={
          <Button
            type="primary"
            disabled={disabled || next.length > VIDEO_MAX_PROMPT}
            onClick={() => {
              onApply(next)
              setOpen(false)
            }}
          >
            应用到全部片段
          </Button>
        }
      >
        <Flex vertical gap={14}>
          <Typography.Text type="secondary">
            设定会写入全局视频提示词，保存并审核后生效。请检查与原提示词是否冲突。声音仍受原声开关控制。
          </Typography.Text>
          <Button disabled={disabled} onClick={() => setValue({ ...value, ...productDirection })}>
            填入工业产品一致性预设
          </Button>
          <Typography.Text type="secondary">
            将替换下方除声音外的拍摄设定。确认应用后需重新审核，已有镜头可能需要重新生成。
          </Typography.Text>
          {directionFields.map((label, i) => (
            <Flex key={label} vertical gap={4}>
              <Typography.Text strong>{label}</Typography.Text>
              <Input
                aria-label={label}
                placeholder={examples[i]}
                value={value[label] ?? ''}
                maxLength={300}
                onChange={event => setValue({ ...value, [label]: event.target.value })}
              />
            </Flex>
          ))}
          <Typography.Text type={next.length > VIDEO_MAX_PROMPT ? 'danger' : 'secondary'}>
            全局提示词 {next.length} / {VIDEO_MAX_PROMPT} 字符
          </Typography.Text>
          <Flex wrap gap={6}>
            <Button
              onClick={() => {
                try {
                  localStorage.setItem(key, JSON.stringify(value))
                  message.success('已保存到本机当前企业模板')
                } catch {
                  message.warning('本机存储不可用')
                }
              }}
            >
              保存本机模板
            </Button>
            <Button
              onClick={() => {
                try {
                  setValue(DirectionSchema.parse(JSON.parse(localStorage.getItem(key) ?? 'null')))
                } catch {
                  message.warning('当前企业没有可用模板')
                }
              }}
            >
              载入模板
            </Button>
            <Button type="text" onClick={() => setValue({})}>
              清空设定
            </Button>
          </Flex>
        </Flex>
      </Drawer>
    </>
  )
}
