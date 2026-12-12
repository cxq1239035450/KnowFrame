/**
 * @file 审核建议补充素材弹窗
 * @description 展示已选建议全文，复用当前任务的首帧和参考图管理。仅保存用户确认的图片变更，不触发改写、审核或生成。
 */
import { VIDEO_MAX_IMAGE_BYTES, type VideoGeneration } from '@knowframe/shared'
import { Button, Flex, Modal, Typography } from 'antd'
import { ReferenceImagesPanel } from './ReferenceImagesPanel'

interface ReviewMaterialsModalProps {
  generation: VideoGeneration
  suggestions: readonly string[]
  onClose: () => void
}

export function ReviewMaterialsModal({
  generation,
  suggestions,
  onClose,
}: ReviewMaterialsModalProps): React.JSX.Element {
  return (
    <Modal
      open
      title="补充素材"
      width={780}
      onCancel={onClose}
      footer={<Button onClick={onClose}>关闭</Button>}
    >
      <Flex vertical gap={16}>
        {suggestions.length > 0 && (
          <Flex vertical gap={6}>
            <Typography.Text strong>已选审核建议（{suggestions.length}）</Typography.Text>
            <ol style={{ margin: 0, paddingInlineStart: 22, maxHeight: '26vh', overflowY: 'auto' }}>
              {suggestions.map((suggestion, index) => (
                <li key={index} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {suggestion}
                </li>
              ))}
            </ol>
          </Flex>
        )}
        <Typography.Text type="secondary">
          仅支持 PNG、JPEG、WebP 图片，每张不超过 {VIDEO_MAX_IMAGE_BYTES / 1024 / 1024}{' '}
          MB。涉及实拍视频的建议可作为补拍清单。
        </Typography.Text>
        <ReferenceImagesPanel generation={generation} embedded />
        <Typography.Text type="secondary">
          图片变更确认后立即保存。修改素材后，请在生成视频页重新审核。
        </Typography.Text>
      </Flex>
    </Modal>
  )
}
