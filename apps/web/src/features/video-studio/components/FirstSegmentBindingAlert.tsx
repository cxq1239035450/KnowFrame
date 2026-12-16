/**
 * @file 首帧起拍第 1 段绑定提示
 * @description 首帧起拍时第 1 段只发送首帧图，若该段分镜仍绑定了参考图，列出这些绑定并提供一键解除；解除只改草稿中的绑定关系，不改分镜正文。
 */
import { Alert, Button } from 'antd'
import {
  describeFirstSegmentBindings,
  FIRST_SEGMENT_REFERENCE_BLOCKED,
  type FirstSegmentBinding,
} from '../first-frame-guard'

interface Props {
  bindings: FirstSegmentBinding[]
  disabled: boolean
  onClear: () => void
}

export function FirstSegmentBindingAlert({
  bindings,
  disabled,
  onClear,
}: Props): React.JSX.Element | null {
  if (!bindings.length) return null
  return (
    <Alert
      type="warning"
      showIcon
      title="第 1 段的参考图绑定不会生效"
      description={`${FIRST_SEGMENT_REFERENCE_BLOCKED}已绑定：${describeFirstSegmentBindings(bindings)}。`}
      action={
        <Button size="small" disabled={disabled} onClick={onClear}>
          解除第 1 段绑定
        </Button>
      }
    />
  )
}
