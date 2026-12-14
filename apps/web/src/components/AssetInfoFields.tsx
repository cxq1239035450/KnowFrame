/**
 * @file 素材信息表单项
 * @description 素材库上传、修改与从视频工作室存入素材库共用的表单项：名称、标签、描述与真实性。只负责排版，放在调用方的 Form 中，提交与校验规整由调用方完成。
 */
import { ASSET_MAX_DESCRIPTION, ASSET_MAX_NAME, ASSET_MAX_TAGS } from '@knowframe/shared'
import { Form, Input, Radio, Select } from 'antd'
import { ASSET_AUTHENTICITY_OPTIONS } from '@/lib/asset-library'

interface AssetInfoFieldsProps {
  /** 名称留空时的说明，例如服务端会按来源命名 */
  namePlaceholder?: string
  /** 真实性由来源决定时（如 Agent 生成的三视图）不让用户选择，只显示说明 */
  fixedAuthenticity?: string
}

export function AssetInfoFields({
  namePlaceholder,
  fixedAuthenticity,
}: AssetInfoFieldsProps): React.JSX.Element {
  return (
    <>
      <Form.Item label="名称" name="name">
        <Input maxLength={ASSET_MAX_NAME} showCount placeholder={namePlaceholder} />
      </Form.Item>
      <Form.Item
        label="真实性"
        name={fixedAuthenticity ? undefined : 'authenticity'}
        extra="告诉写脚本和审核的 Agent 这张图能否当作实拍依据；AI 生成的图只用来参考外观。"
      >
        {fixedAuthenticity ?? <Radio.Group options={ASSET_AUTHENTICITY_OPTIONS} />}
      </Form.Item>
      <Form.Item label="标签" name="tags" extra={`最多 ${ASSET_MAX_TAGS} 个，回车或逗号分隔`}>
        <Select
          mode="tags"
          open={false}
          tokenSeparators={[',', '，']}
          maxCount={ASSET_MAX_TAGS}
          placeholder="例如：阀门、展厅、细节"
        />
      </Form.Item>
      <Form.Item label="画面描述" name="description">
        <Input.TextArea
          rows={3}
          maxLength={ASSET_MAX_DESCRIPTION}
          showCount
          placeholder="可选，例如：DN50 球阀正面，白色背景"
        />
      </Form.Item>
    </>
  )
}
