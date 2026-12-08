/**
 * @file 视频工作室脚本提示词测试
 * @description 验证提示词包含素材、行业版位画像 [P1] 与爆款规律 [T1]（含匹配说明与使用约束）、平台与受众画像、参考图片说明、修改意见、输出语言要求，以及发布文案、Hashtag 与创作依据的要求（可引用编号随资料变化），渲染用平台摘要与 JSON Schema。
 */
import {
  buildPlatformBrief,
  buildRenderPlatformBrief,
  buildScriptPrompt,
  SCRIPT_JSON_SCHEMA,
  type ScriptPromptInput,
} from '../studio/script-prompt'

const base: ScriptPromptInput = {
  inputText: '新品耳机降噪',
  hasImage: false,
  durationSec: 10,
  aspectRatio: '9:16',
  placement: 'tiktok-feed',
  market: 'us',
  outputLanguage: 'en',
}

const persona = {
  title: '耳机 · TikTok 画像',
  content: '## 受众\n通勤上班族',
  topicName: '耳机',
  market: 'us',
  language: 'en',
  matchLevel: 'exact',
} as const

const trend = {
  title: '耳机 · 爆款规律',
  content: '前 2 秒展示降噪前后对比\n高频 Hashtag：#earbuds',
  topicName: null,
  market: 'global',
  language: null,
  matchLevel: 'placement',
} as const

const knowledgeHit = {
  entryId: '11111111-1111-4111-8111-111111111111',
  version: 1,
  title: '卖点',
  excerpt: '续航 30 小时',
  score: 0.9,
  citation: {
    entryId: '11111111-1111-4111-8111-111111111111',
    version: 1,
    title: '卖点',
    sourceUrl: null,
  },
}

describe('buildPlatformBrief', () => {
  it('包含平台、投放位置、市场、受众画像与观看习惯', () => {
    const brief = buildPlatformBrief('youtube-shorts', 'global')
    expect(brief).toContain('发布平台与模块：YouTube / YouTube Shorts 短视频')
    expect(brief).toContain('目标市场：全球通用')
    expect(brief).toContain('推荐规格：20 秒，9:16')
    expect(brief).toContain('【受众画像】')
    expect(brief).toContain('- 画面安全区：')
  })
})

describe('buildRenderPlatformBrief', () => {
  it('取投放位置的官方规格与观看习惯', () => {
    const brief = buildRenderPlatformBrief('instagram-reels')
    expect(brief.label).toBe('Instagram / Instagram Reels 短视频')
    expect(brief.officialSpec).toContain('9:16')
    expect(Object.keys(brief).sort()).toEqual(
      ['captions', 'cta', 'hook', 'label', 'officialSpec', 'pacing', 'safeZone'].sort(),
    )
  })
})

describe('buildScriptPrompt', () => {
  it('包含时长、画幅、素材、平台说明与输出语言要求', () => {
    const prompt = buildScriptPrompt(base)
    expect(prompt).toContain('时长 10 秒、画幅 9:16')
    expect(prompt).toContain('文案：\n新品耳机降噪')
    expect(prompt).toContain('<发布平台>')
    expect(prompt).toContain('目标市场：美国')
    expect(prompt).toContain('必须使用 English（en）编写')
    expect(prompt).toContain('没有参考图片，imageDescription 填空字符串。')
    expect(prompt).not.toContain('<修改意见>')
  })

  it('有参考图片时要求先查看图片并作为首帧', () => {
    const prompt = buildScriptPrompt({ ...base, inputText: null, hasImage: true })
    expect(prompt).toContain('文案：无')
    expect(prompt).toContain('已附上一张参考图片')
    expect(prompt).toContain('作为视频首帧')
  })

  it('带修改意见时附上一版脚本与修改意见；没有修改意见时不附上一版脚本', () => {
    const revised = buildScriptPrompt({ ...base, revisionNote: '更快', previousScript: '旧脚本' })
    expect(revised).toContain('上一版脚本（供修改参考）：\n旧脚本')
    expect(revised).toContain('<修改意见>\n更快\n</修改意见>')
    expect(buildScriptPrompt({ ...base, previousScript: '旧脚本' })).not.toContain('旧脚本')
  })

  it('中日韩语言按字数限制标题与字幕', () => {
    const prompt = buildScriptPrompt({ ...base, outputLanguage: 'ja' })
    expect(prompt).toContain('日本語（ja）')
    expect(prompt).toContain('不超过 20 字的视频标题')
  })

  it('有画像与爆款规律时按编号注入并说明匹配程度与使用约束', () => {
    const prompt = buildScriptPrompt({ ...base, persona, trend, knowledge: [knowledgeHit] })
    expect(prompt).toContain('<行业版位受众画像>')
    expect(prompt).toContain(
      '[P1] 耳机 · TikTok 画像（行业：耳机；与本次投放的版位、市场（美国）、语言一致）',
    )
    expect(prompt).toContain('通勤上班族')
    expect(prompt).toContain('画像中的推断不能当作事实写进脚本')
    expect(prompt).toContain('<爆款规律>')
    expect(prompt).toContain(
      '[T1] 耳机 · 爆款规律（行业：通用；来自其他市场（全球通用），只参考与版位相关的共性）',
    )
    expect(prompt).toContain('不要照搬原内容')
    expect(prompt).toContain('优先选用 [T1] 中推荐或高频出现')
    expect(prompt).toContain('只能从 P1、T1、K1 中选择')
    expect(prompt.indexOf('<行业版位受众画像>')).toBeLessThan(prompt.indexOf('<知识库资料>'))
  })

  it('没有画像、规律与资料时不出现对应段落，创作依据 refs 为空数组', () => {
    const prompt = buildScriptPrompt(base)
    expect(prompt).not.toContain('<行业版位受众画像>')
    expect(prompt).not.toContain('<爆款规律>')
    expect(prompt).toContain(
      '- publishCopy：使用 English，发布到 TikTok 时填写的视频描述，不超过 300 个字符',
    )
    expect(prompt).toContain('- hashtags：3–8 个 Hashtag')
    expect(prompt).toContain('本次没有可引用的资料，返回空数组')
  })

  it('中日韩语言按字数限制发布文案', () => {
    expect(buildScriptPrompt({ ...base, outputLanguage: 'zh-CN' })).toContain('不超过 150 字')
  })

  it('JSON Schema 要求全部脚本字段，创作依据为严格对象', () => {
    expect(SCRIPT_JSON_SCHEMA.required).toEqual([
      'title',
      'imageDescription',
      'script',
      'shots',
      'videoPrompt',
      'negativePrompt',
      'publishCopy',
      'hashtags',
      'creativeBasis',
    ])
    const properties = SCRIPT_JSON_SCHEMA.properties as Record<string, Record<string, unknown>>
    expect(properties.creativeBasis).toMatchObject({
      required: ['hookPattern', 'rationale', 'refs'],
      additionalProperties: false,
    })
  })
})
