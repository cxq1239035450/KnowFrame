/**
 * @file 素材图继续优化输入区
 * @description 已完成素材的“继续优化”：展开后填写修改说明（最多 300 字），由本机 Agent 在当前采用的图上生成一个新版本（约 1–2 分钟，完成后由用户决定是否采用）。素材未完成、参考图已删除、已有版本在生成中或版本已达上限时按钮不可用并提示原因；生成前审核仍有效时先确认（新版本会使审核失效）。
 */
import { EditOutlined } from '@ant-design/icons'
import { VIDEO_MAX_MATERIAL_INSTRUCTION, type VideoMaterialNeed } from '@knowframe/shared'
import { App, Button, Flex, Input, Tooltip, Typography } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { useRefineMaterialNeed } from '../api/material-needs.api'
import { REVIEW_EXPIRY_WARNING } from '../production-review'
import { checkRefineInstruction, hasVersionInFlight, refineBlockReason } from '../material-versions'

interface MaterialRefineFormProps {
  generationId: string
  need: VideoMaterialNeed
  /** 生成前审核仍有效：新版本会使审核失效，提交前先确认 */
  reviewCurrent?: boolean
}

export function MaterialRefineForm({
  generationId,
  need,
  reviewCurrent = false,
}: MaterialRefineFormProps): React.JSX.Element {
  const { message, modal } = App.useApp()
  const refine = useRefineMaterialNeed()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const blocked = refineBlockReason(need)

  const submit = (): void => {
    const checked = checkRefineInstruction(text)
    if (!checked.ok) {
      void message.warning(checked.error)
      return
    }
    const send = (): void =>
      refine.mutate(
        { generationId, needId: need.id, body: { instruction: checked.value } },
        {
          onSuccess: () => {
            setText('')
            setOpen(false)
            void message.success('已提交，本机 Agent 生成新版本约需 1–2 分钟')
          },
          onError: error => void message.error(getErrorMessage(error)),
        },
      )
    if (!reviewCurrent) {
      send()
      return
    }
    modal.confirm({
      title: '生成新版本？',
      content: `继续优化素材${REVIEW_EXPIRY_WARNING}`,
      okText: '仍然生成',
      cancelText: '取消',
      onOk: send,
    })
  }

  if (!open)
    return (
      <Flex gap={8} align="center" wrap>
        <Tooltip title={blocked}>
          <Button
            size="small"
            icon={<EditOutlined />}
            disabled={Boolean(blocked)}
            onClick={() => setOpen(true)}
          >
            继续优化
          </Button>
        </Tooltip>
        {hasVersionInFlight(need) && (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            新版本生成中…
          </Typography.Text>
        )}
      </Flex>
    )

  return (
    <Flex vertical gap={6}>
      <Input.TextArea
        value={text}
        onChange={event => setText(event.target.value)}
        maxLength={VIDEO_MAX_MATERIAL_INSTRUCTION}
        showCount
        autoSize={{ minRows: 2, maxRows: 4 }}
        placeholder="例：背景更暗、去掉人物、改为俯视角度"
        aria-label="修改说明"
      />
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        在当前采用的图上修改，其余部分保持不变；新版本生成后由你选择是否采用。
      </Typography.Text>
      <Flex gap={8}>
        <Tooltip title={blocked}>
          <Button
            size="small"
            type="primary"
            loading={refine.isPending}
            disabled={Boolean(blocked) || !text.trim()}
            onClick={submit}
          >
            生成新版本
          </Button>
        </Tooltip>
        <Button size="small" onClick={() => setOpen(false)}>
          取消
        </Button>
      </Flex>
    </Flex>
  )
}
