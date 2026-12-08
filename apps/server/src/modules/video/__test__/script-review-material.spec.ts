/**
 * @file 视频脚本校验材料测试
 * @description 验证交给 bot 的脚本校验材料包含制作要求、用户素材、行业版位画像 [P1] 与爆款规律 [T1]、带编号的引用资料与分段、提示词、发布文案、Hashtag 与创作依据，以及没有画像、规律、引用资料和发布文案时的说明。
 */
import {
  buildScriptReviewMaterial,
  type ScriptReviewMaterialInput,
} from '../studio/script-review-material'

const input: ScriptReviewMaterialInput = {
  inputText: '新品降噪耳机',
  hasImage: true,
  imageDescription: '白色耳机特写',
  durationSec: 10,
  aspectRatio: '9:16',
  placement: 'tiktok-feed',
  market: 'global',
  outputLanguage: 'en',
  citations: [
    {
      entryId: '11111111-1111-4111-8111-111111111111',
      version: 2,
      title: '降噪耳机卖点',
      sourceUrl: 'https://example.com/a',
    },
  ],
  personaCitation: {
    entryId: '22222222-2222-4222-8222-222222222222',
    version: 1,
    title: '耳机 · TikTok 画像',
    sourceUrl: null,
  },
  trendCitation: {
    entryId: '33333333-3333-4333-8333-333333333333',
    version: 1,
    title: '耳机 · 爆款规律',
    sourceUrl: null,
  },
  title: 'Quiet',
  script: '0-2s hook',
  shots: [
    { startSec: 0, endSec: 2.04, visual: '耳机特写', caption: 'Hear nothing' },
    { startSec: 2.04, endSec: 10, visual: '', caption: 'Buy now' },
  ],
  videoPrompt: 'white earbuds',
  negativePrompt: null,
  publishCopy: 'Silence the commute.',
  hashtags: ['#earbuds', '#tech'],
  creativeBasis: {
    hookPattern: '痛点提问',
    rationale: '借鉴 T1 的前 2 秒对比',
    refs: ['T1', 'K1'],
  },
}

describe('buildScriptReviewMaterial', () => {
  it('包含制作要求、素材、引用资料 [K1] 与分段 [S1]…', () => {
    const material = buildScriptReviewMaterial(input)
    expect(material).toContain('TikTok / TikTok 信息流（For You）')
    expect(material).toContain('English（en）')
    expect(material).toContain('时长：10 秒；画幅：9:16')
    expect(material).toContain('新品降噪耳机')
    expect(material).toContain('参考图片描述：白色耳机特写')
    expect(material).toContain(
      '- [K1] 降噪耳机卖点（https://example.com/a；条目 11111111-1111-4111-8111-111111111111 v2）',
    )
    expect(material).toContain('- [S1] 0–2s 画面：耳机特写／字幕：Hear nothing')
    expect(material).toContain('- [S2] 2–10s 画面：（空）／字幕：Buy now')
    expect(material).toContain('white earbuds')
  })

  it('包含参考的画像 [P1]、爆款规律 [T1]、发布文案、Hashtag 与创作依据', () => {
    const material = buildScriptReviewMaterial(input)
    expect(material).toContain(
      '- [P1] 耳机 · TikTok 画像（无来源链接；条目 22222222-2222-4222-8222-222222222222 v1）',
    )
    expect(material).toContain('- [T1] 耳机 · 爆款规律（无来源链接；')
    expect(material).toContain('## 发布文案\nSilence the commute.')
    expect(material).toContain('## 推荐 Hashtag\n#earbuds #tech')
    expect(material).toContain('- 开场钩子模式：痛点提问')
    expect(material).toContain('- 参考资料：T1、K1')
    expect(material).toContain('P1、T1、K1')
  })

  it('没有引用资料与文案时给出说明', () => {
    const material = buildScriptReviewMaterial({
      ...input,
      inputText: null,
      hasImage: false,
      citations: [],
      personaCitation: null,
      trendCitation: null,
      publishCopy: null,
      hashtags: [],
      creativeBasis: null,
    })
    expect(material).toContain('本次没有检索到可用的知识库资料')
    expect(material).toContain('- 行业版位画像：无')
    expect(material).toContain('- 爆款规律：无')
    expect(material).toContain('## 发布文案\n（无）')
    expect(material).toContain('## 创作依据\n（无）')
    expect(material).toContain('（没有文案，只提供了参考图片）')
    expect(material).not.toContain('参考图片描述')
  })
})
