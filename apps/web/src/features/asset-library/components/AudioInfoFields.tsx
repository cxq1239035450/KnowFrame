/**
 * @file 背景音乐信息表单项
 * @description 上传与修改背景音乐共用的表单项：名称、标签、授权说明（必填）与描述。只负责排版，放在调用方的 Form 中，提交与校验规整由调用方完成。
 */
import {
  ASSET_MAX_DESCRIPTION,
  ASSET_MAX_LICENSE_NOTE,
  ASSET_MAX_NAME,
  ASSET_MAX_TAGS,
} from '@knowframe/shared'
import { Form, Input, Select } from 'antd'

export function AudioInfoFields(): React.JSX.Element {
  return (
    <>
      <Form.Item label="名称" name="name">
        <Input maxLength={ASSET_MAX_NAME} showCount placeholder="默认使用文件名" />
      </Form.Item>
      <Form.Item
        label="授权说明"
        name="licenseNote"
        required
        extra="写明音乐来源与授权方式，例如曲库名称与授权编号、自有版权或 CC0；发布前便于核对版权。"
      >
        <Input.TextArea
          rows={2}
          maxLength={ASSET_MAX_LICENSE_NOTE}
          showCount
          placeholder="例如：某某曲库商用授权，编号 A-2026-001"
        />
      </Form.Item>
      <Form.Item label="标签" name="tags" extra={`最多 ${ASSET_MAX_TAGS} 个，回车或逗号分隔`}>
        <Select
          mode="tags"
          open={false}
          tokenSeparators={[',', '，']}
          maxCount={ASSET_MAX_TAGS}
          placeholder="例如：轻快、科技感、展会"
        />
      </Form.Item>
      <Form.Item label="描述" name="description">
        <Input.TextArea
          rows={2}
          maxLength={ASSET_MAX_DESCRIPTION}
          showCount
          placeholder="可选，例如：钢琴与弦乐，节奏平稳，适合产品介绍"
        />
      </Form.Item>
    </>
  )
}
