/**
 * @file 草稿操作按钮测试
 * @description 验证保存草稿只在有改动、内容有效且任务空闲时可用，历史版本入口始终显示，渲染时不发起保存或恢复。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { DraftSaveActions } from '../hooks/useDraftSave'
import { DraftActions } from './DraftActions'

vi.mock('../api/video-drafts.api', () => ({
  useVideoDraftRevisions: () => ({ data: undefined, isLoading: false, error: null }),
  useVideoDraftRevision: () => ({ data: undefined, error: null }),
}))

const actions: DraftSaveActions = {
  saving: false,
  restoring: false,
  save: vi.fn(),
  restore: vi.fn(),
  reportError: vi.fn(),
}
const generation = { id: '00000000-0000-4000-8000-000000000001', draftRevision: 2 }

function render(state: { modified: boolean; invalid?: string; locked: boolean }): string {
  return renderToStaticMarkup(
    <DraftActions
      generation={generation as VideoGeneration}
      actions={actions}
      modified={state.modified}
      invalid={state.invalid}
      locked={state.locked}
    />,
  )
}

const saveButton = (html: string): string =>
  html.match(/<button[^>]*>(?:(?!<\/button>).)*保存草稿/)?.[0] ?? ''

describe('DraftActions', () => {
  it('有改动且内容有效时可保存', () => {
    const html = render({ modified: true, locked: false })
    expect(saveButton(html)).not.toContain('disabled')
    expect(html).toContain('历史版本')
  })

  it('没有改动、内容无效或任务执行中时不能保存，历史版本仍可查看', () => {
    for (const state of [
      { modified: false, locked: false },
      { modified: true, invalid: '分镜时间不连续', locked: false },
      { modified: true, locked: true },
    ]) {
      const html = render(state)
      expect(saveButton(html)).toContain('disabled')
      expect(html).toContain('历史版本')
    }
    expect(actions.save).not.toHaveBeenCalled()
    expect(actions.restore).not.toHaveBeenCalled()
  })
})
