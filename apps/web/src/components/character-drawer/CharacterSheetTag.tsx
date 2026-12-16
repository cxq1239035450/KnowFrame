/**
 * @file 角色设定图状态标签
 * @description 按最近一次设定图生成与确认情况显示状态：生成中、生成失败、已确认或未确认。供角色卡片、角色抽屉与视频工作室共用。
 */
import { LoadingOutlined } from '@ant-design/icons'
import type { Character } from '@knowframe/shared'
import { Tag } from 'antd'
import { characterSheetState } from '@/lib/characters'

export function CharacterSheetTag({
  character,
}: {
  character: Pick<Character, 'sheetGeneration' | 'confirmedSheetAssetId'>
}): React.JSX.Element {
  switch (characterSheetState(character)) {
    case 'running':
      return (
        <Tag color="processing" icon={<LoadingOutlined />}>
          设定图生成中
        </Tag>
      )
    case 'failed':
      return <Tag color="error">设定图生成失败</Tag>
    case 'confirmed':
      return <Tag color="success">已确认设定图</Tag>
    case 'none':
      return <Tag>未确认设定图</Tag>
  }
}
