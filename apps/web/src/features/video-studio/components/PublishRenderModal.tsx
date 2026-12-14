/**
 * @file 发布成片对话框
 * @description 选择一个或多个投放位置（按平台分组，显示各位置已有的发布状态；已发布或发布中的不能再选，失败或中断的可以重新发布），编辑发布文案与 Hashtag（默认取生成任务的发布文案与推荐 Hashtag）后提交；提交后对话框保留并轮询各位置的发布状态，可跳转到“发布与数据”页。发布方式由服务端配置，mock 时明确提示为模拟发布。
 */
import { VIDEO_MAX_PUBLISH_COPY, type VideoGeneration } from '@knowframe/shared'
import {
  Alert,
  App,
  Button,
  Checkbox,
  Flex,
  Form,
  Input,
  Modal,
  Select,
  Spin,
  Tag,
  Typography,
} from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useCreateVideoPublications, useRenderPublications } from '../api/video-publication.api'
import { useVideoGeneration, useVideoStudioMeta } from '../api/video-studio.api'
import {
  buildPlacementChoices,
  buildPublishRequest,
  describeCreateResult,
  type PlacementChoiceGroup,
  publicationStatusBadge,
  type PublishFormValues,
} from '../video-publication'

export interface PublishTarget {
  renderId: string
  title: string
  generationId: string | null
  renderCreatedAt?: string
}

interface PublishRenderModalProps {
  target: PublishTarget | undefined
  onClose: () => void
  onViewPublications: (renderId: string) => void
}

function initialValues(
  generation: VideoGeneration | undefined,
  groups: PlacementChoiceGroup[],
): PublishFormValues {
  const selectable = groups.flatMap(group => group.choices).filter(choice => !choice.disabled)
  const preferred = generation?.placement
  return {
    placements:
      selectable.some(choice => choice.value === preferred) && preferred ? [preferred] : [],
    caption: generation?.publishCopy ?? '',
    hashtags: generation?.hashtags ?? [],
  }
}

function PublishForm({
  target,
  generation,
  groups,
  onSubmitted,
}: {
  target: PublishTarget
  generation: VideoGeneration | undefined
  groups: PlacementChoiceGroup[]
  onSubmitted: () => void
}): React.JSX.Element {
  const { message } = App.useApp()
  const [form] = Form.useForm<PublishFormValues>()
  const create = useCreateVideoPublications()

  const handleFinish = async (values: PublishFormValues): Promise<void> => {
    const built = buildPublishRequest(target.renderId, values)
    if (!built.ok) {
      message.warning(built.error)
      return
    }
    try {
      const result = await create.mutateAsync(built.value)
      message.success(describeCreateResult(result))
      form.setFieldValue('placements', [])
      onSubmitted()
    } catch (error) {
      message.error(`发布失败：${getErrorMessage(error)}`)
    }
  }

  return (
    <Form<PublishFormValues>
      id="publish-render-form"
      form={form}
      layout="vertical"
      initialValues={initialValues(generation, groups)}
      onFinish={handleFinish}
    >
      <Form.Item
        name="placements"
        label="投放位置（可多选）"
        rules={[{ required: true, type: 'array', min: 1, message: '至少选择一个投放位置' }]}
      >
        <Checkbox.Group style={{ width: '100%' }}>
          <Flex vertical gap={8} style={{ width: '100%' }}>
            {groups.map(group => (
              <Flex key={group.platform} gap={12} wrap align="center">
                <Typography.Text strong style={{ width: 80 }}>
                  {group.platform}
                </Typography.Text>
                {group.choices.map(choice => {
                  const badge = choice.existing
                    ? publicationStatusBadge(choice.existing)
                    : undefined
                  return (
                    <Checkbox key={choice.value} value={choice.value} disabled={choice.disabled}>
                      {choice.label}
                      {badge && (
                        <Tag color={badge.color} style={{ marginInlineStart: 6 }}>
                          {badge.label}
                        </Tag>
                      )}
                    </Checkbox>
                  )
                })}
              </Flex>
            ))}
          </Flex>
        </Checkbox.Group>
      </Form.Item>
      <Form.Item name="caption" label="发布文案">
        <Input.TextArea
          autoSize={{ minRows: 3, maxRows: 8 }}
          showCount
          maxLength={VIDEO_MAX_PUBLISH_COPY}
        />
      </Form.Item>
      <Form.Item name="hashtags" label="Hashtag" extra="输入后按回车、空格或逗号添加，自动补 #">
        <Select mode="tags" open={false} tokenSeparators={[' ', ',', '，']} placeholder="#tag" />
      </Form.Item>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        已发布的投放位置不会重复发布；发布失败的可以再次勾选重新发布，会使用这里的文案。
      </Typography.Text>
    </Form>
  )
}

export function PublishRenderModal({
  target,
  onClose,
  onViewPublications,
}: PublishRenderModalProps): React.JSX.Element {
  const generation = useVideoGeneration(target?.generationId ?? undefined)
  const publications = useRenderPublications(target?.renderId)
  const { data: meta } = useVideoStudioMeta()
  const groups = buildPlacementChoices(publications.data?.items ?? [])
  const loading =
    Boolean(target) &&
    (publications.isLoading || (Boolean(target?.generationId) && generation.isLoading))
  const isMock = meta?.publisherEngine.id === 'mock'
  const copyModifiedAfterRender = Boolean(
    target?.renderCreatedAt &&
      generation.data?.updatedAt &&
      Date.parse(generation.data.updatedAt) - Date.parse(target.renderCreatedAt) > 5_000,
  )

  return (
    <Modal
      title={target ? `发布到社媒平台：${target.title}` : ''}
      open={Boolean(target)}
      width={760}
      destroyOnHidden
      onCancel={onClose}
      footer={
        target && (
          <Flex justify="space-between">
            <Button onClick={() => onViewPublications(target.renderId)}>查看发布与数据</Button>
            <Flex gap={8}>
              <Button onClick={onClose}>关闭</Button>
              <Button
                type="primary"
                htmlType="submit"
                form="publish-render-form"
                disabled={loading}
              >
                发布
              </Button>
            </Flex>
          </Flex>
        )
      }
    >
      <Flex vertical gap={12}>
        {meta && (
          <Alert
            type={isMock ? 'warning' : 'info'}
            showIcon
            title={
              isMock
                ? `发布方式：${meta.publisherEngine.label}。演示用，不会真的发布到平台，链接与数据均为模拟。`
                : `发布方式：${meta.publisherEngine.label}`
            }
          />
        )}
        {copyModifiedAfterRender && (
          <Alert
            type="info"
            showIcon
            title="该成片生成后任务脚本或发布文案曾有更新，请核对下方默认带出的文案与 Hashtag 是否与本版成片一致。"
          />
        )}
        {publications.error && (
          <Alert
            type="error"
            showIcon
            title={`读取已有发布记录失败：${getErrorMessage(publications.error)}`}
          />
        )}
        {target &&
          (loading ? (
            <Spin />
          ) : (
            <PublishForm
              key={target.renderId}
              target={target}
              generation={generation.data}
              groups={groups}
              onSubmitted={() => void publications.refetch()}
            />
          ))}
      </Flex>
    </Modal>
  )
}
