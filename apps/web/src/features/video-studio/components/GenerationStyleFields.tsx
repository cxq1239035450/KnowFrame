/**
 * @file 内容风格与画面风格字段
 * @description 新建生成任务表单中的“内容风格”“画面风格”两列输入：可选择 shared 中的预设或手动填写，不填由 Agent 按平台习惯决定；外贸预设模式隐藏内容风格（由预设结构决定），只保留画面风格。需放在 Form 内使用。
 */
import {
  VIDEO_CONTENT_STYLE_PRESETS,
  VIDEO_MAX_STYLE,
  VIDEO_VISUAL_STYLE_PRESETS,
} from '@knowframe/shared'
import { AutoComplete, Col, Form, Row } from 'antd'

const CONTENT_STYLE_OPTIONS = VIDEO_CONTENT_STYLE_PRESETS.map(preset => ({
  value: preset.label,
  label: preset.label,
}))
const VISUAL_STYLE_OPTIONS = VIDEO_VISUAL_STYLE_PRESETS.map(preset => ({
  value: preset.label,
  label: preset.label,
}))

export function GenerationStyleFields({
  showContentStyle = true,
}: {
  showContentStyle?: boolean
}): React.JSX.Element {
  return (
    <Row gutter={12}>
      {showContentStyle && (
        <Col xs={24} sm={12}>
          <Form.Item
            name="contentStyle"
            label="内容风格"
            tooltip="脚本的叙事方式、结构与语气；可选择预设或手动填写，不填由 Agent 按平台习惯决定"
          >
            <AutoComplete
              allowClear
              options={CONTENT_STYLE_OPTIONS}
              maxLength={VIDEO_MAX_STYLE}
              placeholder="选择或填写，如教程干货"
            />
          </Form.Item>
        </Col>
      )}
      <Col xs={24} sm={showContentStyle ? 12 : 24}>
        <Form.Item
          name="visualStyle"
          label="画面风格"
          tooltip="镜头、光线、色调与质感；可选择预设或手动填写，不填由 Agent 按平台习惯决定"
        >
          <AutoComplete
            allowClear
            options={VISUAL_STYLE_OPTIONS}
            maxLength={VIDEO_MAX_STYLE}
            placeholder="选择或填写，如电影感"
          />
        </Form.Item>
      </Col>
    </Row>
  )
}
