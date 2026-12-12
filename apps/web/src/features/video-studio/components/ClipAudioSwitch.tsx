/**
 * @file 原生声音开关
 * @description 生成镜头时选择是否请求模型生成原生音频。
 */
import { Flex, Switch, Typography } from 'antd'

interface ClipAudioSwitchProps {
  checked?: boolean
  disabled?: boolean
  hint: string
  onChange?: (checked: boolean) => void
}

export function ClipAudioSwitch({
  checked = false,
  disabled,
  hint,
  onChange,
}: ClipAudioSwitchProps): React.JSX.Element {
  return (
    <Flex vertical gap={4}>
      <Flex gap={8} align="center">
        <Switch
          checked={checked}
          disabled={disabled}
          onChange={value => onChange?.(value)}
          aria-label="生成画面声音"
        />
        <Typography.Text>生成画面声音（HappyWan 原生音频）</Typography.Text>
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {hint}
      </Typography.Text>
    </Flex>
  )
}
