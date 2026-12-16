/**
 * @file 角色设定图生成区
 * @description 让 Agent 按角色设定与已有图片生成一张设定图（正面、侧面、背面全身像画在同一张横图上），可附修改意见在已确认的设定图基础上调整。展示最近一次生成的进度与失败原因；生成成功的图片需用户确认后才作为设定图使用。
 */
import { CHARACTER_MAX_SHEET_NOTE, type Character } from '@knowframe/shared'
import { Alert, App, Button, Flex, Input, Spin, Typography } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import type { CharacterDrawerApi } from './character-drawer.types'
import { CharacterSheetTag } from './CharacterSheetTag'

interface CharacterSheetSectionProps {
  character: Character
  disabled: boolean
  api: Pick<CharacterDrawerApi, 'useGenerateCharacterSheet' | 'useConfirmCharacterSheet'>
}

function LatestGeneration({
  character,
  api,
}: {
  character: Character
  api: Pick<CharacterDrawerApi, 'useConfirmCharacterSheet'>
}): React.JSX.Element | null {
  const { message } = App.useApp()
  const confirm = api.useConfirmCharacterSheet()
  const latest = character.sheetGeneration
  if (!latest) return null
  if (latest.running)
    return (
      <Alert
        type="info"
        showIcon
        icon={<Spin size="small" />}
        message={`第 ${latest.round} 版设定图生成中，通常需要一到两分钟，可以先关闭抽屉。`}
      />
    )
  if (latest.status === 'failed')
    return (
      <Alert
        type="error"
        showIcon
        message={`第 ${latest.round} 版设定图生成失败`}
        description={latest.error ?? '未知原因，请重新生成'}
      />
    )
  const image = character.images.find(item => item.id === latest.imageId)
  if (!image?.assetId || image.assetId === character.confirmedSheetAssetId) return null
  return (
    <Alert
      type="success"
      showIcon
      message={`第 ${latest.round} 版设定图已生成，确认后写脚本时优先使用。`}
      action={
        <Button
          htmlType="button"
          size="small"
          type="primary"
          loading={confirm.isPending}
          onClick={() =>
            confirm.mutate(
              { id: character.id, body: { imageId: latest.imageId } },
              {
                onSuccess: () => void message.success('已确认设定图'),
                onError: error => void message.error(getErrorMessage(error)),
              },
            )
          }
        >
          确认使用
        </Button>
      }
    />
  )
}

export function CharacterSheetSection({
  character,
  disabled,
  api,
}: CharacterSheetSectionProps): React.JSX.Element {
  const { message } = App.useApp()
  const [note, setNote] = useState('')
  const generate = api.useGenerateCharacterSheet()
  const running = Boolean(character.sheetGeneration?.running)
  const submit = (): void => {
    const trimmed = note.trim()
    generate.mutate(
      { id: character.id, body: trimmed ? { note: trimmed } : {} },
      {
        onSuccess: () => {
          setNote('')
          void message.success('已提交设定图生成')
        },
        onError: error => void message.error(getErrorMessage(error)),
      },
    )
  }
  return (
    <Flex vertical gap={12}>
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Typography.Title level={5} style={{ margin: 0 }}>
          设定图
        </Typography.Title>
        <CharacterSheetTag character={character} />
      </Flex>
      <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
        Agent 参考角色设定和已有图片，把正面、侧面、背面全身像画在一张横图上。生成结果标注为 AI
        生成并存入素材库，确认后才会作为设定图使用。
      </Typography.Paragraph>
      <LatestGeneration character={character} api={api} />
      <Input.TextArea
        aria-label="修改意见"
        value={note}
        disabled={disabled || running}
        autoSize={{ minRows: 2, maxRows: 4 }}
        maxLength={CHARACTER_MAX_SHEET_NOTE}
        showCount
        placeholder={
          character.confirmedSheetAssetId
            ? '可选：在已确认的设定图基础上要调整的地方，如：外套换成浅灰色'
            : '可选：补充要求，如：背景纯白，站姿自然'
        }
        onChange={event => setNote(event.target.value)}
      />
      <div>
        <Button
          htmlType="button"
          type="primary"
          disabled={disabled || running}
          loading={generate.isPending}
          onClick={submit}
        >
          {character.sheetGeneration ? '重新生成设定图' : '生成设定图'}
        </Button>
      </div>
    </Flex>
  )
}
