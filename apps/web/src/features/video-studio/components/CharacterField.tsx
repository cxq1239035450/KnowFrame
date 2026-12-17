/**
 * @file 脚本任务的角色选择
 * @description 新建脚本任务时从角色库选择最多 3 个出镜角色：下拉项直观展示缩略图、图片就绪状态标签（已确认设定图 / 仅参考图 / 无图片 / 生成中）与外观摘要；支持按名称远程检索，并可直接在当前页面打开内嵌角色抽屉新建角色（自动勾选）或为已有角色补图，避免路由跳转导致视频表单草稿丢失。CharacterField 需放在 Form 内使用，选择控件 CharacterSelectControl 也可单独受控使用（如对话创建的要点卡片）。
 */
import { EditOutlined, PlusOutlined, UserOutlined } from '@ant-design/icons'
import { type Character, VIDEO_MAX_CHARACTERS } from '@knowframe/shared'
import { Avatar, Button, Divider, Flex, Form, Select, Tag, Typography } from 'antd'
import { useMemo, useState } from 'react'
import { CharacterDrawer } from '@/components/character-drawer/CharacterDrawer'
import { appendSelectedCharacterId, characterReadiness, characterSummary } from '@/lib/characters'
import { videoCharacterDrawerApi } from '../api/character-drawer.api'
import { useSelectableCharacters } from '../api/characters.api'

/** undefined 表示关闭抽屉，null 表示新建角色，字符串表示编辑指定角色 */
type DrawerTarget = string | null | undefined

interface CharacterSelectControlProps {
  id?: string
  value?: string[]
  onChange?: (next: string[]) => void
}

export function CharacterSelectControl({
  id,
  value,
  onChange,
}: CharacterSelectControlProps): React.JSX.Element {
  const [keyword, setKeyword] = useState('')
  const [drawerTarget, setDrawerTarget] = useState<DrawerTarget>()

  const baseQuery = useSelectableCharacters()
  const searchQuery = useSelectableCharacters(keyword || undefined)
  const { data, isLoading, isError } = keyword ? searchQuery : baseQuery

  const knownCharacters = useMemo(() => {
    const map = new Map<string, Character>()
    for (const item of baseQuery.data?.items ?? []) map.set(item.id, item)
    for (const item of data?.items ?? []) map.set(item.id, item)
    return map
  }, [baseQuery.data?.items, data?.items])

  const options = useMemo(() => {
    const list = [...(data?.items ?? [])]
    const seen = new Set(list.map(item => item.id))
    for (const selectedId of value ?? []) {
      const cached = knownCharacters.get(selectedId)
      if (cached && !seen.has(selectedId)) {
        list.push(cached)
        seen.add(selectedId)
      }
    }
    return list.map(character => ({
      value: character.id,
      label: character.name,
      character,
    }))
  }, [data?.items, knownCharacters, value])

  const imagelessSelected = (value ?? [])
    .map(selectedId => knownCharacters.get(selectedId))
    .filter((item): item is Character => Boolean(item && item.images.length === 0))

  const handleCreated = (newId: string): void => {
    setDrawerTarget(newId)
    const next = appendSelectedCharacterId(value, newId)
    if (next !== value) onChange?.(next)
  }

  return (
    <Flex vertical gap={6}>
      <Select
        id={id}
        mode="multiple"
        allowClear
        showSearch
        filterOption={false}
        maxCount={VIDEO_MAX_CHARACTERS}
        loading={isLoading}
        value={value}
        onChange={next => onChange?.(next)}
        placeholder={
          isError
            ? '角色加载失败，可以不选角色'
            : `可选，最多 ${VIDEO_MAX_CHARACTERS} 个（支持按名称搜索）`
        }
        options={options}
        onSearch={nextKeyword => setKeyword(nextKeyword.trim())}
        onOpenChange={open => {
          if (!open) setKeyword('')
        }}
        popupRender={menu => (
          <>
            {menu}
            <Divider style={{ margin: '6px 0' }} />
            <Flex justify="space-between" align="center" style={{ padding: '4px 8px' }}>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                在当前页新建或补图不会丢失脚本表单内容
              </Typography.Text>
              <Button
                htmlType="button"
                type="link"
                size="small"
                icon={<PlusOutlined />}
                onMouseDown={event => event.preventDefault()}
                onClick={() => setDrawerTarget(null)}
              >
                新建角色
              </Button>
            </Flex>
          </>
        )}
        labelRender={({ value: itemValue, label }) => {
          const character =
            typeof itemValue === 'string' ? knownCharacters.get(itemValue) : undefined
          if (!label && !character) {
            return (
              <Typography.Text type="secondary">
                {typeof itemValue === 'string' && isLoading ? '加载中' : '不可用的角色'}
              </Typography.Text>
            )
          }
          const readiness = character ? characterReadiness(character) : null
          return (
            <Flex gap={4} align="center" style={{ display: 'inline-flex' }}>
              <span>{character?.name ?? label}</span>
              {readiness?.status === 'empty' && (
                <Tag
                  color="warning"
                  style={{ marginInlineEnd: 0, fontSize: 11, lineHeight: '16px' }}
                >
                  无图
                </Tag>
              )}
            </Flex>
          )
        }}
        optionRender={({ data: option }) => {
          const readiness = characterReadiness(option.character)
          return (
            <Flex justify="space-between" align="center" gap={8}>
              <Flex gap={8} align="center" style={{ minWidth: 0, flex: 1 }}>
                <Avatar
                  shape="square"
                  size={32}
                  src={option.character.coverUrl ?? undefined}
                  icon={<UserOutlined />}
                />
                <Flex vertical style={{ minWidth: 0, flex: 1 }}>
                  <Flex gap={6} align="center" wrap>
                    <Typography.Text ellipsis>{option.character.name}</Typography.Text>
                    <Tag color={readiness.color} style={{ marginInlineEnd: 0 }}>
                      {readiness.label}
                    </Tag>
                  </Flex>
                  <Typography.Text type="secondary" ellipsis style={{ fontSize: 12 }}>
                    {characterSummary(option.character) || '未填写外观'}
                  </Typography.Text>
                </Flex>
              </Flex>
              <Button
                htmlType="button"
                type="text"
                size="small"
                icon={<EditOutlined />}
                aria-label={`编辑角色 ${option.character.name}`}
                onMouseDown={event => event.preventDefault()}
                onClick={event => {
                  event.stopPropagation()
                  setDrawerTarget(option.character.id)
                }}
              >
                编辑
              </Button>
            </Flex>
          )
        }}
      />
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Button
          htmlType="button"
          type="link"
          size="small"
          icon={<PlusOutlined />}
          style={{ padding: 0, height: 'auto' }}
          onClick={() => setDrawerTarget(null)}
        >
          {knownCharacters.size > 0 || isLoading ? '新建出镜角色' : '还没有角色，立即新建'}
        </Button>
        {imagelessSelected.length > 0 && (
          <Flex gap={6} wrap align="center">
            <Typography.Text type="warning" style={{ fontSize: 12 }}>
              无参考图将无法自动绑定画面：
            </Typography.Text>
            {imagelessSelected.map(character => (
              <Button
                key={character.id}
                htmlType="button"
                type="link"
                size="small"
                style={{ padding: 0, height: 'auto', fontSize: 12 }}
                onClick={() => setDrawerTarget(character.id)}
              >
                为「{character.name}」补图
              </Button>
            ))}
          </Flex>
        )}
      </Flex>
      {drawerTarget !== undefined && (
        <CharacterDrawer
          open
          characterId={drawerTarget ?? undefined}
          api={videoCharacterDrawerApi}
          onCreated={handleCreated}
          onClose={() => setDrawerTarget(undefined)}
        />
      )}
    </Flex>
  )
}

export function CharacterField(): React.JSX.Element {
  return (
    <Form.Item
      name="characterIds"
      label="出镜角色"
      tooltip="角色的外观、服装、性格与说话语气会写进脚本；脚本完成后，角色图片自动加为参考图，并绑定到画面描述中出现角色名称的分镜"
    >
      <CharacterSelectControl />
    </Form.Item>
  )
}
