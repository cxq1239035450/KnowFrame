/**
 * @file 视频脚本创作表单
 * @description 使用当前企业的文案或产品原图创建任务，提供分场景示例、草稿恢复和可覆盖的推荐值，提交前确定视频生成方式（首帧起拍时另传首帧图）；可由父级传入一次性的预填文案（如视频分析摘要）。提交成功后由父级打开脚本详情。
 */
import { ArrowRightOutlined, DeleteOutlined, FormOutlined } from '@ant-design/icons'
import {
  VIDEO_MAX_INPUT_TEXT,
  VideoContentDirection,
  type VideoGeneration,
} from '@knowframe/shared'
import {
  Alert,
  Button,
  Card,
  Flex,
  Form,
  Input,
  Popconfirm,
  Select,
  Tooltip,
  Typography,
} from 'antd'
import { useEffect, useRef } from 'react'
import { WorkspaceProfileField } from '@/components/WorkspaceProfileField'
import { useGenerationBrief } from '../hooks/useGenerationBrief'
import { BriefSettings } from './BriefSettings'
import { ClipStartFields } from './ClipStartFields'
import { EngineHint } from './EngineHint'
import { ImagePicker } from './ImagePicker'
import '../video-brief.css'

function exampleFor(free: boolean, company: boolean): string {
  if (free)
    return '用近景演示如何整理杂乱的办公桌。先展示桌面上缠绕的线材，再分步展示分类、固定和收纳，最后对比整理前后的效果。'
  if (company)
    return '向海外采购商介绍阀门的装配和检验过程。用工厂实拍展示装配工序、检验方法和包装，标出需要补拍的镜头，不虚构产能或认证。'
  return '向海外采购商介绍不锈钢球阀。先展示整体外观，用近景突出手柄和连接处，再演示开关动作，最后邀请客户索取规格表。'
}

interface GenerationFormProps {
  onCreated: (generation: VideoGeneration) => void
  /** 预填到创作文案的内容，同一段文字只填一次，填入后调用 onSeeded */
  seedText?: string
  onSeeded?: () => void
}

export function GenerationForm({
  onCreated,
  seedText,
  onSeeded,
}: GenerationFormProps): React.JSX.Element {
  const brief = useGenerationBrief(onCreated)
  const { form, mode, topics, image, pending } = brief
  const seeded = useRef<string>(undefined)
  useEffect(() => {
    if (!seedText || seeded.current === seedText) return
    seeded.current = seedText
    form.setFieldValue('inputText', seedText)
    brief.change({ inputText: seedText })
    onSeeded?.()
  }, [seedText, form, brief, onSeeded])
  const inputText = Form.useWatch<string>('inputText', form)
  const direction = Form.useWatch<VideoContentDirection>('contentDirection', form)
  const topicId = Form.useWatch<string>('topicId', form)
  const staleTopic =
    topicId && topics.data && !topics.data.items.some(topic => topic.id === topicId)
  const topicOptions = (topics.data?.items ?? []).map(topic => ({
    value: topic.id,
    label: topic.enabled ? topic.name : `${topic.name}（已停用）`,
  }))
  const insertExample = (): void => {
    const text = exampleFor(mode === 'free', direction === VideoContentDirection.COMPANY)
    form.setFieldValue('inputText', text)
    brief.change({ inputText: text })
  }
  return (
    <Form
      className="video-brief-form"
      form={form}
      layout="vertical"
      disabled={pending}
      initialValues={brief.initialValues}
      onValuesChange={brief.change}
      onFinish={brief.finish}
    >
      <div className="video-brief-grid">
        <Card
          title="创作素材"
          size="small"
          extra={
            <Typography.Text className="video-brief-note" type="secondary">
              文案和产品原图至少提供一项
            </Typography.Text>
          }
        >
          <div className="video-brief-copy">
            {!inputText?.trim() && (
              <Button
                size="small"
                type="link"
                icon={<FormOutlined />}
                className="video-brief-example"
                onClick={insertExample}
              >
                填入示例
              </Button>
            )}
            <Form.Item name="inputText" label="创作文案">
              <Input.TextArea
                autoSize={{ minRows: 5, maxRows: 9 }}
                showCount
                maxLength={VIDEO_MAX_INPUT_TEXT}
                placeholder="想拍什么？写下产品、目标受众和最想突出的卖点。"
                onKeyDown={event => {
                  if (
                    (event.ctrlKey || event.metaKey) &&
                    event.key === 'Enter' &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault()
                    form.submit()
                  }
                }}
              />
            </Form.Item>
          </div>
          <ImagePicker state={image} missing={brief.missingImage} disabled={pending} />
          <div className="video-brief-pair">
            <WorkspaceProfileField name="enterpriseProfileId" />
            <Form.Item
              name="topicId"
              label="行业（可选）"
              tooltip="优先参考本企业该行业的已审批资料，并推荐市场与语言。"
              validateStatus={staleTopic ? 'warning' : undefined}
              help={staleTopic ? '该行业不可用，请清空或重新选择。' : undefined}
            >
              <Select
                allowClear
                showSearch={{ optionFilterProp: 'label' }}
                placeholder="不限行业"
                options={topicOptions}
                loading={topics.isLoading}
                notFoundContent={topics.error ? '读取行业失败' : '可在行业采集配置中添加行业'}
              />
            </Form.Item>
          </div>
          {topics.error && (
            <Alert
              type="warning"
              showIcon
              title="读取行业失败"
              action={
                <Button size="small" onClick={() => void topics.refetch()}>
                  重试
                </Button>
              }
            />
          )}
        </Card>
        <BriefSettings mode={mode} />
      </div>
      <ClipStartFields
        firstFrame={brief.firstFrame}
        missingFirstFrame={brief.missingFirstFrame}
        disabled={pending}
      />
      <div className="video-submit-bar">
        {brief.error && <Alert type="error" showIcon title={brief.error} />}
        <Flex justify="space-between" align="center" gap={10} wrap>
          <Flex align="center" gap={10} wrap>
            <Flex vertical gap={2}>
              <Typography.Text strong>
                {image.preparing || brief.firstFrame.preparing
                  ? '正在处理图片…'
                  : brief.missingImage
                    ? '请重新选择产品原图，或选择不使用图片'
                    : !inputText?.trim() && !image.image
                      ? '先填写创作文案，或上传产品原图'
                      : brief.missingFirstFrame
                        ? '首帧起拍需要上传首帧图'
                        : '本步生成脚本和分镜，视频稍后单独确认。'}
              </Typography.Text>
              <EngineHint />
            </Flex>
            {brief.storageStatus && (
              <Tooltip title="仅在当前标签页暂存文字和设置。刷新后需要重新选择图片。">
                <Typography.Text className="video-brief-note" type="secondary">
                  {brief.storageStatus}
                </Typography.Text>
              </Tooltip>
            )}
          </Flex>
          <Flex gap={8} wrap align="center" className="video-brief-actions">
            {brief.storageStatus && (
              <Popconfirm
                title="清空本次创作并恢复初始设置？"
                okText="清空"
                onConfirm={brief.reset}
              >
                <Button
                  icon={<DeleteOutlined />}
                  aria-label="清空草稿"
                  disabled={pending || image.preparing}
                />
              </Popconfirm>
            )}
            {brief.manual.length > 0 && (
              <Button onClick={brief.restoreRecommended}>恢复推荐</Button>
            )}
            <Button
              type="primary"
              size="large"
              htmlType="submit"
              aria-keyshortcuts="Control+Enter Meta+Enter"
              title="在文案框按 Ctrl / ⌘ + Enter 可快速提交"
              icon={<ArrowRightOutlined />}
              iconPlacement="end"
              loading={pending}
              disabled={
                image.preparing ||
                brief.firstFrame.preparing ||
                !brief.ready ||
                brief.missingImage ||
                Boolean(image.error)
              }
            >
              {pending ? '正在提交脚本任务' : '生成脚本'}
            </Button>
          </Flex>
        </Flex>
      </div>
    </Form>
  )
}
