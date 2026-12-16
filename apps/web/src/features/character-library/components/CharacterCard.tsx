/**
 * @file 角色卡片
 * @description 角色库网格中的一个角色：封面（已确认的设定图或第一张图片，没有图片时显示占位图标）、名称、设定图状态、图片数量与外观摘要。点击整张卡片打开角色抽屉，只负责展示。
 */
import { UserOutlined } from '@ant-design/icons'
import type { Character } from '@knowframe/shared'
import { Card, Flex, Image, Tag, Typography } from 'antd'
import { characterSummary } from '@/lib/characters'
import { CharacterSheetTag } from '@/components/character-drawer/CharacterSheetTag'

interface CharacterCardProps {
  character: Character
  onOpen: () => void
}

export function CharacterCard({ character, onOpen }: CharacterCardProps): React.JSX.Element {
  const summary = characterSummary(character)
  return (
    <Card
      size="small"
      hoverable
      onClick={onOpen}
      cover={
        <Flex
          align="center"
          justify="center"
          style={{ aspectRatio: '1 / 1', background: 'var(--ant-color-fill-quaternary)' }}
        >
          {character.coverUrl ? (
            <Image
              src={character.coverUrl}
              alt={character.name}
              preview={false}
              style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
            />
          ) : (
            <UserOutlined style={{ fontSize: 40, color: 'var(--ant-color-text-quaternary)' }} />
          )}
        </Flex>
      }
    >
      <Flex vertical gap={4}>
        <Typography.Text strong ellipsis={{ tooltip: character.name }}>
          {character.name}
        </Typography.Text>
        <Flex gap={4} wrap>
          <CharacterSheetTag character={character} />
          <Tag bordered={false}>{character.images.length} 张图</Tag>
        </Flex>
        <Typography.Text type="secondary" ellipsis={{ tooltip: summary }} style={{ fontSize: 12 }}>
          {summary || '未填写外观'}
        </Typography.Text>
      </Flex>
    </Card>
  )
}
