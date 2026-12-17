/**
 * @file 脚本创作底部提交栏
 * @description 展示脚本创作表单的前置校验提示、引擎状态、本标签页暂存提示，以及清空草稿、恢复推荐与提交生成脚本按钮。
 */
import { ArrowRightOutlined, DeleteOutlined } from '@ant-design/icons'
import { Alert, Button, Flex, Popconfirm, Tooltip, Typography } from 'antd'
import type { useGenerationBrief } from '../hooks/useGenerationBrief'
import { EngineHint } from './EngineHint'

interface Props {
  brief: ReturnType<typeof useGenerationBrief>
  inputText: string | undefined
}

export function GenerationSubmitBar({ brief, inputText }: Props): React.JSX.Element {
  const { image, pending } = brief
  const promptText =
    image.preparing || brief.firstFrame.preparing
      ? '正在处理图片…'
      : brief.missingImage
        ? '请重新选择产品原图，或选择不使用图片'
        : !inputText?.trim() && !image.image
          ? '先填写创作文案，或上传产品原图'
          : brief.missingFirstFrame
            ? '首帧起拍需要上传首帧图'
            : '本步生成脚本和分镜，视频稍后单独确认。'

  return (
    <div className="video-submit-bar">
      {brief.error && <Alert type="error" showIcon title={brief.error} />}
      <Flex justify="space-between" align="center" gap={10} wrap>
        <Flex align="center" gap={10} wrap>
          <Flex vertical gap={2}>
            <Typography.Text strong>{promptText}</Typography.Text>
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
            <Popconfirm title="清空本次创作并恢复初始设置？" okText="清空" onConfirm={brief.reset}>
              <Button
                icon={<DeleteOutlined />}
                aria-label="清空草稿"
                disabled={pending || image.preparing}
              />
            </Popconfirm>
          )}
          {brief.manual.length > 0 && <Button onClick={brief.restoreRecommended}>恢复推荐</Button>}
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
  )
}
