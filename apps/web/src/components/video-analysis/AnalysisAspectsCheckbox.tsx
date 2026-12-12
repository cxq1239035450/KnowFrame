/**
 * @file 视频分析补充维度选择
 * @description 勾选视频分析的补充维度（视听包装、节奏剪辑、人物出镜、爆款因素，悬停显示说明）；剧本、运镜、产品总是分析，不在这里选择。受控组件，放在 antd Form.Item 内使用。
 */
import {
  ALL_VIDEO_ANALYSIS_ASPECTS,
  VIDEO_ANALYSIS_ASPECT_DESCRIPTIONS,
  VIDEO_ANALYSIS_ASPECT_LABELS,
  type VideoAnalysisAspect,
} from '@knowframe/shared'
import { Checkbox, Tooltip } from 'antd'

/** 主维度总是分析，提示文案在多个表单中复用 */
export const ANALYSIS_ASPECTS_HINT = '剧本、运镜、产品总是分析；勾选的补充维度会标出突出程度'

interface AnalysisAspectsCheckboxProps {
  value?: VideoAnalysisAspect[]
  onChange?: (value: VideoAnalysisAspect[]) => void
  disabled?: boolean
}

export function AnalysisAspectsCheckbox({
  value,
  onChange,
  disabled,
}: AnalysisAspectsCheckboxProps): React.JSX.Element {
  return (
    <Checkbox.Group<VideoAnalysisAspect> value={value} onChange={onChange} disabled={disabled}>
      {ALL_VIDEO_ANALYSIS_ASPECTS.map(aspect => (
        <Checkbox key={aspect} value={aspect}>
          <Tooltip title={VIDEO_ANALYSIS_ASPECT_DESCRIPTIONS[aspect]}>
            {VIDEO_ANALYSIS_ASPECT_LABELS[aspect]}
          </Tooltip>
        </Checkbox>
      ))}
    </Checkbox.Group>
  )
}
