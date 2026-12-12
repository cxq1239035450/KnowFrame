/**
 * @file 企业画像编辑弹窗
 * @description 人工编辑画像内容：名称、主营行业、简介、产品（名称、类别、说明，可增删）、应用场景、目标客户、卖点、目标市场、采集与分析用的关键词与 Hashtag（输入后规范化）、想要与不想要的内容；置信度与依据页面保留生成时的结果。保存后内容版本加 1；前端先校验并给出中文提示，服务端错误显示在弹窗内。
 */
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import {
  ENTERPRISE_MAX_HASHTAGS,
  ENTERPRISE_MAX_KEYWORDS,
  ENTERPRISE_MAX_PRODUCTS,
  ENTERPRISE_NAME_MAX_LENGTH,
  type EnterpriseProfile,
  type EnterpriseProfileContent,
} from '@knowframe/shared'
import { Alert, App, Button, Col, Form, Input, Modal, Row } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useUpdateEnterpriseProfile } from '../api/enterprise.api'
import {
  buildUpdateProfileRequest,
  type ProfileFormValues,
  toProfileFormValues,
} from '../enterprise-profile'
import { HashtagListField, TagListField } from './TagListField'

interface ProfileEditModalProps {
  profile: EnterpriseProfile
  content: EnterpriseProfileContent
  onClose: () => void
}

export function ProfileEditModal({
  profile,
  content,
  onClose,
}: ProfileEditModalProps): React.JSX.Element {
  const [form] = Form.useForm<ProfileFormValues>()
  const { message } = App.useApp()
  const update = useUpdateEnterpriseProfile()

  const handleOk = async (): Promise<void> => {
    let values: ProfileFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    const body = buildUpdateProfileRequest(values)
    if (!body.ok) {
      message.error(body.error)
      return
    }
    try {
      await update.mutateAsync({ id: profile.id, body: body.value })
      message.success('已保存企业画像')
      onClose()
    } catch {
      // 服务端错误由 update.error 显示在弹窗内
    }
  }

  return (
    <Modal
      open
      title={`编辑企业画像：${content.name}`}
      width={880}
      okText="保存"
      confirmLoading={update.isPending}
      onOk={() => void handleOk()}
      onCancel={onClose}
    >
      {update.error && (
        <Alert
          type="error"
          showIcon
          title={`保存失败：${getErrorMessage(update.error)}`}
          style={{ marginBottom: 16 }}
        />
      )}
      <Alert
        type="info"
        showIcon
        title="保存后内容版本加 1，新的情报采集与视频分析将使用最新内容"
        style={{ marginBottom: 16 }}
      />
      <Form
        form={form}
        layout="vertical"
        initialValues={toProfileFormValues(content)}
        disabled={update.isPending}
      >
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item
              name="name"
              label="企业名称"
              rules={[{ required: true, whitespace: true, message: '请填写企业名称' }]}
            >
              <Input maxLength={ENTERPRISE_NAME_MAX_LENGTH} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="industry"
              label="主营行业"
              rules={[{ required: true, whitespace: true, message: '请填写主营行业' }]}
            >
              <Input maxLength={100} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item
          name="summary"
          label="简介"
          rules={[{ required: true, whitespace: true, message: '请填写简介' }]}
        >
          <Input.TextArea rows={3} maxLength={1000} showCount />
        </Form.Item>
        <Form.Item label="产品" required>
          <Form.List name="products">
            {(fields, { add, remove }) => (
              <>
                {fields.map(field => (
                  <Row key={field.key} gutter={8} align="top">
                    <Col span={6}>
                      <Form.Item name={[field.name, 'name']}>
                        <Input placeholder="名称" maxLength={100} />
                      </Form.Item>
                    </Col>
                    <Col span={6}>
                      <Form.Item name={[field.name, 'category']}>
                        <Input placeholder="类别" maxLength={100} />
                      </Form.Item>
                    </Col>
                    <Col span={11}>
                      <Form.Item name={[field.name, 'description']}>
                        <Input placeholder="用途、规格或特点（可选）" maxLength={500} />
                      </Form.Item>
                    </Col>
                    <Col span={1}>
                      <Button
                        type="text"
                        icon={<DeleteOutlined />}
                        aria-label="删除产品"
                        onClick={() => remove(field.name)}
                      />
                    </Col>
                  </Row>
                ))}
                <Button
                  type="dashed"
                  icon={<PlusOutlined />}
                  disabled={fields.length >= ENTERPRISE_MAX_PRODUCTS}
                  onClick={() => add({ name: '', category: '', description: '' })}
                >
                  添加产品
                </Button>
              </>
            )}
          </Form.List>
        </Form.Item>
        <Row gutter={16}>
          <Col span={12}>
            <TagListField name="applications" label="应用场景" max={20} />
          </Col>
          <Col span={12}>
            <TagListField name="targetCustomers" label="目标客户" max={10} />
          </Col>
          <Col span={12}>
            <TagListField name="sellingPoints" label="卖点" max={10} />
          </Col>
          <Col span={12}>
            <TagListField name="markets" label="目标市场" max={10} />
          </Col>
          <Col span={12}>
            <TagListField
              name="keywords"
              label="关键词"
              max={ENTERPRISE_MAX_KEYWORDS}
              required
              extra="判断爆款内容是否相关，中英文均可"
            />
          </Col>
          <Col span={12}>
            <HashtagListField max={ENTERPRISE_MAX_HASHTAGS} />
          </Col>
          <Col span={12}>
            <TagListField name="wantedContent" label="想要的内容" max={10} />
          </Col>
          <Col span={12}>
            <TagListField name="excludedContent" label="不想要的内容" max={10} />
          </Col>
        </Row>
      </Form>
    </Modal>
  )
}
