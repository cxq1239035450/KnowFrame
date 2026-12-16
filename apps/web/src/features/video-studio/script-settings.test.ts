/**
 * @file 脚本写作设置比对测试
 * @description 覆盖设置一致、逐项差异、模型默认值归一与从任务读取当前设置。
 */
import type { VideoGeneration, VideoScriptSettings } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { currentScriptSettings, scriptSettingsChanges } from './script-settings'

const written: VideoScriptSettings = {
  clipAudio: false,
  captionsEnabled: true,
  clipSplitMode: 'smart',
  clipGuideMode: 'reference',
  clipModel: null,
  hasFirstFrame: false,
}

describe('scriptSettingsChanges', () => {
  it('设置一致时没有差异', () => {
    expect(scriptSettingsChanges(written, { ...written })).toEqual([])
  })

  it('逐项列出中文差异', () => {
    expect(
      scriptSettingsChanges(written, {
        clipAudio: true,
        captionsEnabled: false,
        clipSplitMode: 'single',
        clipGuideMode: 'first_frame',
        clipModel: 'happywan-prime',
        hasFirstFrame: true,
      }),
    ).toEqual([
      '镜头声音：静音 → 有声',
      '成片字幕：有字幕 → 无字幕',
      '生成方式：智能分组（推荐） → 整段一次生成',
      '引导方式：参考图保持一致 → 首帧起拍',
      '模型：服务端默认 → HappyWan Prime 增强',
      '首帧图：未上传 → 已上传',
    ])
  })

  it('模型为空时按服务端默认模型比较', () => {
    const current = { ...written, clipModel: 'happywan' as const }
    expect(scriptSettingsChanges(written, current, 'happywan')).toEqual([])
    expect(scriptSettingsChanges(written, current)).toEqual(['模型：服务端默认 → HappyWan 标准'])
  })
})

it('currentScriptSettings 从任务读取设置，模型缺省为 null', () => {
  const g = {
    clipAudio: true,
    captionsEnabled: false,
    clipSplitMode: 'per_shot',
    clipGuideMode: 'first_frame',
  } as VideoGeneration
  expect(currentScriptSettings(g, true)).toEqual({
    clipAudio: true,
    captionsEnabled: false,
    clipSplitMode: 'per_shot',
    clipGuideMode: 'first_frame',
    clipModel: null,
    hasFirstFrame: true,
  })
})
