/**
 * @file 脚本任务角色选择组件测试
 * @description 验证出镜角色选择器改为当前页内嵌按钮新建与补图（不再渲染跳页链接导致表单草稿丢失），以及选中无图片角色时展示无图提醒与快捷补图按钮。
 */
import { type Character, CharacterStatus } from '@knowframe/shared'
import { Form } from 'antd'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { CharacterField } from './CharacterField'

const mockItems: Character[] = []

vi.mock('../api/characters.api', () => ({
  useSelectableCharacters: () => ({
    data: { items: mockItems, total: mockItems.length, page: 1, pageSize: 100 },
    isLoading: false,
    isError: false,
  }),
}))

const makeCharacter = (id: string, name: string, hasImage: boolean): Character => ({
  id,
  name,
  appearance: '短发',
  wardrobe: '深蓝工装',
  personality: '',
  speakingTone: '',
  voiceId: null,
  status: CharacterStatus.ACTIVE,
  confirmedSheetAssetId: null,
  coverUrl: null,
  images: hasImage
    ? [
        {
          id: '00000000-0000-4000-8000-000000000011',
          assetId: '00000000-0000-4000-8000-000000000012',
          role: 'front',
          origin: 'upload',
          status: 'succeeded',
          sortOrder: 0,
          round: null,
          note: null,
          engine: null,
          error: null,
          mediaUrl: '/mock.png',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ]
    : [],
  sheetGeneration: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})

describe('CharacterField', () => {
  it('角色库为空时提供内嵌新建按钮，不渲染离开当前页面的路由链接', () => {
    mockItems.length = 0
    const html = renderToStaticMarkup(
      <Form initialValues={{ characterIds: [] }}>
        <CharacterField />
      </Form>,
    )
    expect(html).toContain('还没有角色，立即新建')
    expect(html).not.toContain('href="/characters"')
  })

  it('选中无图片的角色时展示无图标签与一键补图入口', () => {
    const idA = '00000000-0000-4000-8000-00000000000a'
    const idB = '00000000-0000-4000-8000-00000000000b'
    mockItems.splice(
      0,
      mockItems.length,
      makeCharacter(idA, '林工程师', false),
      makeCharacter(idB, '王经理', true),
    )
    const html = renderToStaticMarkup(
      <Form initialValues={{ characterIds: [idA, idB] }}>
        <CharacterField />
      </Form>,
    )
    expect(html).toContain('新建出镜角色')
    expect(html).toContain('无图')
    expect(html).toContain('为「林工程师」补图')
    expect(html).not.toContain('为「王经理」补图')
    expect(html).not.toContain('href="/characters"')
  })
})
