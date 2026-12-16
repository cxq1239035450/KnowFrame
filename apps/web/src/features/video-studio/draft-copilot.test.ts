/**
 * @file 创作助手纯函数测试
 * @description 验证发送前对未保存修改的处理（无修改直接发送、能保存先保存、不能保存时提醒原因）与输入框提示。
 */
import { describe, expect, it } from 'vitest'
import { copilotPlaceholder, copilotPreflight, DRAFT_COPILOT_SUGGESTIONS } from './draft-copilot'

describe('copilotPreflight', () => {
  it('没有修改时直接发送', () => {
    expect(copilotPreflight({ modified: false, saveBlockedReason: '任务执行中' })).toEqual({
      kind: 'send',
    })
  })

  it('有修改且能保存时先保存草稿', () => {
    expect(copilotPreflight({ modified: true, saveBlockedReason: undefined })).toEqual({
      kind: 'save',
    })
  })

  it('有修改但不能保存时照常发送并给出原因', () => {
    expect(copilotPreflight({ modified: true, saveBlockedReason: '分镜时间不连续' })).toEqual({
      kind: 'unsaved',
      reason: '分镜时间不连续',
    })
  })
})

describe('copilotPlaceholder', () => {
  it('保存中优先，其次回答中', () => {
    expect(copilotPlaceholder({ pending: true, saving: true })).toContain('保存')
    expect(copilotPlaceholder({ pending: true, saving: false })).toContain('请稍候')
    expect(copilotPlaceholder({ pending: false, saving: false })).toContain('审核意见')
    expect(DRAFT_COPILOT_SUGGESTIONS.length).toBeGreaterThan(0)
  })
})
