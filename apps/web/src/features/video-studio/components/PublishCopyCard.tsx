/**
 * @file 发布文案与 Hashtag 卡片
 * @description 展示 Agent 写的发布文案与推荐 Hashtag，一键复制为可直接粘贴到平台的文本；可编辑后保存（Hashtag 自动补 # 并去重，不影响脚本与成片）。正在写新脚本时不能编辑，新脚本会带来新的发布文案。
 */
import { VIDEO_MAX_PUBLISH_COPY, type VideoGeneration } from '@knowframe/shared'
import { App, Button, Card, Flex, Form, Input, Select, Tag, Typography } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { useUpdatePublishCopy } from '../api/video-studio.api'
import {
  buildPublishCopyRequest,
  formatPublishText,
  type PublishCopyFormValues,
} from '../creative-basis'

function PublishCopyEditor({
  generation,
  onDone,
}: {
  generation: VideoGeneration
  onDone: () => void
}): React.JSX.Element {
  const { message } = App.useApp()
  const update = useUpdatePublishCopy()

  const handleFinish = async (values: PublishCopyFormValues): Promise<void> => {
    const built = buildPublishCopyRequest(values)
    if (!built.ok) {
      message.warning(built.error)
      return
    }
    try {
      await update.mutateAsync({ id: generation.id, body: built.value })
      message.success('已保存发布文案')
      onDone()
    } catch (error) {
      message.error(`保存失败：${getErrorMessage(error)}`)
    }
  }

  return (
    <Form<PublishCopyFormValues>
      layout="vertical"
      initialValues={{ publishCopy: generation.publishCopy ?? '', hashtags: generation.hashtags }}
      onFinish={handleFinish}
    >
      <Form.Item name="publishCopy" label="发布文案">
        <Input.TextArea
          autoSize={{ minRows: 3, maxRows: 10 }}
          showCount
          maxLength={VIDEO_MAX_PUBLISH_COPY}
        />
      </Form.Item>
      <Form.Item name="hashtags" label="Hashtag" extra="输入后按回车、空格或逗号添加，自动补 #">
        <Select mode="tags" open={false} tokenSeparators={[' ', ',', '，']} placeholder="#tag" />
      </Form.Item>
      <Flex gap={8}>
        <Button type="primary" htmlType="submit" loading={update.isPending}>
          保存
        </Button>
        <Button onClick={onDone} disabled={update.isPending}>
          取消
        </Button>
      </Flex>
    </Form>
  )
}

export function PublishCopyCard({
  generation,
}: {
  generation: VideoGeneration
}): React.JSX.Element {
  const [editing, setEditing] = useState(false)
  const text = formatPublishText(generation.publishCopy, generation.hashtags)
  const locked = generation.status === 'scripting'

  return (
    <Card
      size="small"
      title="发布文案与 Hashtag"
      extra={
        !editing && (
          <Flex gap={12} align="center">
            {text && (
              <Typography.Text copyable={{ text, tooltips: ['复制文案与 Hashtag', '已复制'] }}>
                复制
              </Typography.Text>
            )}
            <Button size="small" disabled={locked} onClick={() => setEditing(true)}>
              编辑
            </Button>
          </Flex>
        )
      }
    >
      {editing ? (
        <PublishCopyEditor generation={generation} onDone={() => setEditing(false)} />
      ) : (
        <Flex vertical gap={8}>
          <Typography.Paragraph style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
            {generation.publishCopy || (
              <Typography.Text type="secondary">没有发布文案，可点击“编辑”填写</Typography.Text>
            )}
          </Typography.Paragraph>
          {generation.hashtags.length > 0 && (
            <Flex gap={4} wrap>
              {generation.hashtags.map(tag => (
                <Tag key={tag} color="blue">
                  {tag}
                </Tag>
              ))}
            </Flex>
          )}
        </Flex>
      )}
    </Card>
  )
}
