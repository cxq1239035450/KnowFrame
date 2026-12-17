/**
 * @file 视频脚本校验材料测试
 * @description 验证审核材料中的制作要求、素材、创作与引用依据、外贸预设和发布文案，以及写脚本时采用的审核经验。核对实际分组的段内时间、衔接与模型图号。
 */
import {
  type EnterpriseProfileContent,
  PersonaConfidence,
  VideoTradePresetId,
} from '@knowframe/shared'
import {
  buildScriptReviewGuidance,
  buildScriptReviewMaterial,
  type ScriptReviewMaterialInput,
} from '../studio/script-review-material'
import { scriptSelfCheckLines } from '../studio/script-self-check'
import { tradeOptions } from './video-trade.fixtures'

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

const profileContent: EnterpriseProfileContent = {
  name: 'DQSV',
  summary: '始创于 2010 年的工业阀门制造商，出厂测试可达 ANSI Class VI。',
  industry: '工业阀门制造',
  products: [{ name: '控制阀', category: '阀门', description: '高压差工况调节' }],
  applications: ['油气'],
  targetCustomers: ['EPC 采购经理'],
  sellingPoints: ['出厂测试'],
  markets: ['中东'],
  keywords: ['control valve'],
  hashtags: ['#controlvalve'],
  wantedContent: ['阀门剖面演示'],
  excludedContent: ['家装水管维修'],
  confidence: PersonaConfidence.MEDIUM,
  evidence: [{ url: 'https://dqsvalve.com/about', note: '公司简介' }],
}

describe('buildScriptReviewMaterial', () => {
  it('智能分组按段标注相对时间、跨段状态与实际模型图号，整组共用首帧规则', () => {
    const imageId = 'f4c9069b-9f3d-4e2a-82ed-a749fee896e0'
    const resources = [{ kind: 'prop' as const, name: '耳机', imageId }]
    const grouped: ScriptReviewMaterialInput = {
      ...input,
      splitMode: 'smart',
      hasFirstFrame: true,
      referenceIds: [imageId],
      assetEvidence: '参考图 1：耳机',
      shots: [
        { startSec: 0, endSec: 2, visual: '拿出耳机', caption: '', resources },
        { startSec: 2, endSec: 6, visual: '拿起耳机', caption: '', resources },
        {
          startSec: 6,
          endSec: 10,
          visual: '戴上耳机',
          caption: '',
          resources,
          startNewGroup: true,
        },
      ],
    }
    const text = buildScriptReviewMaterial(grouped)
    expect(text).toContain('第 1 段 · 镜头 1–2')
    expect(text).toContain('段内 2–6 秒')
    expect(text).toContain('第 2 段 · 镜头 3（手动另起一段）')
    expect(text).toContain('段内 0–4 秒')
    expect(text).toContain('不要重演该段动作：「拿起耳机」')
    expect(text.match(/模型图3/g)).toHaveLength(2)
    expect(text.match(/模型图2/g)).toHaveLength(1)
    expect(text).not.toContain(imageId)
    const first = buildScriptReviewMaterial({ ...grouped, guideMode: 'first_frame' })
    expect(first.match(/首帧优先，本段不发送参考图/g)).toHaveLength(2)
    expect(first.match(/模型图2/g)).toHaveLength(1)
  })
  it('按视觉核验参考图和实际模型图片两套编号说明分镜资源，不带内部标识', () => {
    const imageId = 'f4c9069b-9f3d-4e2a-82ed-a749fee896e0'
    const bound: ScriptReviewMaterialInput = {
      ...input,
      hasFirstFrame: true,
      referenceIds: [imageId],
      assetEvidence: '参考图 1：耳机',
      shots: input.shots.map(shot => ({
        ...shot,
        visual: '耳机特写',
        resources: [
          { kind: 'prop', name: '耳机', imageId, fileName: '不要泄露.png' },
          { kind: 'scene', name: '商场', imageId },
        ],
      })),
    }
    const text = buildScriptReviewMaterial(bound)
    expect(text).toContain('道具「耳机」对应参考图 1（模型图3）')
    expect(text).toContain('道具「耳机」对应参考图 1（模型图2）')
    expect(text).toContain('场景「商场」对应参考图 1（正文未引用）')
    expect(text).not.toContain(imageId)
    expect(text).not.toContain('不要泄露.png')
    const first = buildScriptReviewMaterial({
      ...bound,
      guideMode: 'first_frame',
      splitMode: 'single',
    })
    expect(first).toContain('首帧优先，本段不发送参考图')
    expect(first).not.toContain('模型图')
  })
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
    expect(buildScriptReviewGuidance(input)).toContain('P1、T1、K1')
    expect(material).not.toContain('## 校验要求')
  })

  it('附上写脚本时使用的企业画像要点，没有画像时不出现该段', () => {
    const material = buildScriptReviewMaterial({
      ...input,
      enterpriseProfile: profileContent,
    })
    expect(material).toContain('## 写脚本时使用的企业画像（由企业官网整理）')
    expect(material).toContain('简介：始创于 2010 年的工业阀门制造商，出厂测试可达 ANSI Class VI。')
    expect(buildScriptReviewMaterial(input)).not.toContain('企业画像（由企业官网整理）')
  })

  it('审核要求把企业画像列为事实来源，说明制作约定、评分标准与严重度，结论由系统计算', () => {
    const guidance = buildScriptReviewGuidance(input)
    expect(guidance).toContain('写脚本时使用的企业画像')
    expect(guidance).toContain('负面提示词排除 on-screen text、subtitles、captions 是正确设置')
    expect(guidance).toContain('各段单独编号')
    expect(guidance).toContain('不因此扣分或要求补拍')
    expect(guidance).toContain('逐条核对是否违反')
    for (const line of scriptSelfCheckLines()) expect(guidance).toContain(line)
    expect(guidance).toContain('9–10 可以直接生成')
    expect(guidance).toContain('0–2 无法生成')
    expect(guidance).toContain('同一根因只列一条')
    expect(guidance).toContain('总分与结论由系统按维度分和问题严重度计算')
  })

  it('写脚本时采用了审核经验时，审核要求逐条列出并要求注明重犯的经验编号；没有时不出现', () => {
    const guidance = buildScriptReviewGuidance({
      reviewLessons: [
        {
          citation: {
            entryId: '22222222-2222-4222-8222-222222222222',
            version: 1,
            title: '审核经验 · 素材',
            sourceUrl: null,
          },
          group: 'materials',
          rule: '工厂实景必须用实拍图',
        },
      ],
    })
    expect(guidance).toContain('  [L1] 素材：工厂实景必须用实拍图')
    expect(guidance).toContain('重犯 L1：')
    expect(buildScriptReviewGuidance(input)).not.toContain('过往审核经验')
    expect(buildScriptReviewGuidance({ reviewLessons: [] })).not.toContain('过往审核经验')
  })
  it('制作要求中包含内容风格与画面风格，未指定时标注未指定', () => {
    expect(buildScriptReviewMaterial(input)).toContain('- 内容风格：未指定；画面风格：未指定')
    expect(
      buildScriptReviewMaterial({ ...input, contentStyle: '痛点解决', visualStyle: '电影感' }),
    ).toContain('- 内容风格：痛点解决；画面风格：电影感')
  })
  it('不烧录字幕时提示 bot 不按字幕扣分、重点检查画面是否自明；开启或未提供时不出现', () => {
    const off = buildScriptReviewMaterial({ ...input, captionsEnabled: false })
    expect(off).toContain('- 字幕：成片不烧录字幕，分段字幕只供审核参考')
    expect(buildScriptReviewGuidance({ captionsEnabled: false })).toContain(
      '不要因字幕可读性、长度或位置扣分，重点检查每个分段的画面是否自明',
    )
    for (const material of [
      buildScriptReviewGuidance(input),
      buildScriptReviewGuidance({ captionsEnabled: true }),
      buildScriptReviewMaterial(input),
      buildScriptReviewMaterial({ ...input, captionsEnabled: true }),
    ]) {
      expect(material).not.toContain('不烧录字幕')
    }
  })

  it('外贸预设任务附上预设结构、询盘动作、核心信息与实拍要求，并要求检查结构、询盘动作与待补充占位', () => {
    const trade = tradeOptions({
      presetId: VideoTradePresetId.QUALITY_INSPECTION,
      coreMessage: '每台阀门出厂前压力测试',
    })
    const material = buildScriptReviewMaterial({
      ...input,
      trade,
    })
    expect(material).toContain('## 外贸预设\n- 预设：质量检测展示')
    expect(material).toContain('- 固定内容结构：检验项目 → 检验过程 → 判定依据 → 记录')
    expect(material).toContain('- 询盘动作：索取规格（英文：Ask us for the specification sheet.')
    expect(material).toContain('- 本条核心信息：每台阀门出厂前压力测试')
    expect(material).toContain('【需实拍素材】')
    const guidance = buildScriptReviewGuidance({ trade })
    expect(guidance).toContain('表达了指定的询盘动作')
    expect(guidance).toContain('[待补充：')
    expect(guidance).not.toContain('每台阀门出厂前压力测试')
    expect(buildScriptReviewGuidance(input)).not.toContain('询盘动作')

    const free = buildScriptReviewMaterial(input)
    expect(free).not.toContain('## 外贸预设')
    expect(free).not.toContain('询盘动作')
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
