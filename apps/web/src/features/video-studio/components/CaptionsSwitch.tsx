/**
 * @file 烧录字幕开关
 * @description 控制视频剪辑的字幕烧录，关闭时保留可再次编辑的字幕轨。
 */
import { Flex, Switch, Typography } from 'antd'

interface CaptionsSwitchProps {
  checked?: boolean
  disabled?: boolean
  hint: string
  onChange?: (checked: boolean) => void
}

export function CaptionsSwitch({
  checked = true,
  disabled,
  hint,
  onChange,
}: CaptionsSwitchProps): React.JSX.Element {
  return (
    <Flex vertical gap={4}>
      <Flex gap={8} align="center">
        <Switch
          checked={checked}
          disabled={disabled}
          onChange={value => onChange?.(value)}
          aria-label="烧录字幕"
        />
        <Typography.Text>烧录字幕</Typography.Text>
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {hint}
      </Typography.Text>
    </Flex>
  )
}
