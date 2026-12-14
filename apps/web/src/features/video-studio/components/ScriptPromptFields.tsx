/**
 * @file 镜头生成脚本字段
 * @description 在镜头生成表单中并排呈现脚本和提示词，保留原有字段限制与表单联动。
 */
import {
  VIDEO_MAX_NEGATIVE_PROMPT,
  VIDEO_MAX_PROMPT,
  VIDEO_MAX_SCRIPT,
  VIDEO_MAX_TITLE,
} from '@knowframe/shared'
import { Form, Input } from 'antd'

export function ScriptPromptFields(): React.JSX.Element {
  return (
    <div className="video-script-grid">
      <div>
        <Form.Item name="title" label="标题">
          <Input maxLength={VIDEO_MAX_TITLE} showCount />
        </Form.Item>
        <Form.Item name="script" label="脚本">
          <Input.TextArea rows={7} maxLength={VIDEO_MAX_SCRIPT} />
        </Form.Item>
      </div>
      <div>
        <Form.Item
          name="videoPrompt"
          label="视频提示词"
          extra="每段都会使用这段提示词。建议写共用的主体外观、光线和风格，具体动作和时间写在各分镜内。"
        >
          <Input.TextArea rows={5} maxLength={VIDEO_MAX_PROMPT} />
        </Form.Item>
        <Form.Item name="negativePrompt" label="负面提示词">
          <Input.TextArea rows={3} maxLength={VIDEO_MAX_NEGATIVE_PROMPT} />
        </Form.Item>
      </div>
    </div>
  )
}
