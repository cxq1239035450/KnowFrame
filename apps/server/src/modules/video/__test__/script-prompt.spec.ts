/**
 * @file 视频工作室脚本提示词测试
 * @description 验证相邻分镜动作衔接、全局画面约束、素材、用户指定的内容风格与画面风格、对话创建时确认的创意方向与要求（按它安排钩子与结构，位于事实红线之后、画像与爆款规律之前）、行业版位画像 [P1] 与爆款规律 [T1]（含匹配说明与使用约束）、平台与受众画像、参考图片说明、按生成方式与首帧起拍写出的分段要求与已有参考图名称、修改意见、镜头原生声音开关对应的声音要求、字幕烧录开关（关闭时要求画面自明、caption 改为参考字幕，声音字幕都关闭时强调只靠画面，外贸任务的询盘动作改由发布文案与收尾画面承担）、输出语言要求，以及发布文案、Hashtag 与创作依据的要求（可引用编号随资料变化）；企业画像要点注入、外贸预设段落（内容结构顺序、选项说明、目标采购商与核心信息、按输出语言给出的询盘动作、仅实拍证据预设出现的【需实拍素材】要求）、外贸事实红线与 3–5 个 B 端 Hashtag，选用角色卡时的角色设定段落（跳过空字段、要求分镜原样使用角色名称，章节提示词同样包含），自由创作不出现外贸段落，交付前自查清单（章节提示词不重复）、知识库资料之后的过往审核经验 [L*] 及其核对要求，渲染用平台摘要与 JSON Schema。
 */
import { findVideoInquiryCta, VideoInquiryCtaId, VideoTradePresetId } from '@knowframe/shared'
import {
  buildPlatformBrief,
  buildRenderPlatformBrief,
  buildScriptPrompt,
  characterSection,
  clipPlanSection,
  creativeBriefSection,
  SCRIPT_JSON_SCHEMA,
  type ScriptPromptInput,
} from '../studio/script-prompt'
import { scriptSelfCheckLines } from '../studio/script-self-check'
import { tradeOptions, tradeProfileSample } from './video-trade.fixtures'

const base: ScriptPromptInput = {
  inputText: '新品耳机降噪',
  hasImage: false,
  durationSec: 10,
  aspectRatio: '9:16',
  placement: 'tiktok-feed',
  market: 'us',
  outputLanguage: 'en',
  clipAudio: false,
  captionsEnabled: true,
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

describe('characterSection', () => {
  const lin = {
    name: '小林',
    appearance: '短发，圆脸',
    wardrobe: '蓝色工装',
    personality: '',
    speakingTone: '热情、口语化',
  }

  it('注入角色设定（跳过空字段），并要求分镜画面原样使用角色名称', () => {
    const prompt = buildScriptPrompt({ ...base, characters: [lin] })
    expect(prompt).toContain('<角色>\n- 名称：小林')
    expect(prompt).toContain(
      '- 名称：小林\n  外观：短发，圆脸\n  服装与配饰：蓝色工装\n  说话语气：热情、口语化',
    )
    expect(prompt).not.toContain('性格：')
    expect(prompt).toContain('角色出镜时 visual 原样写出角色名称')
    expect(characterSection([])).toEqual([])
    expect(buildScriptPrompt(base)).not.toContain('<角色>')
  })

  it('章节提示词同样包含角色设定', () => {
    expect(buildScriptPrompt({ ...base, characters: [lin] }, true)).toContain('- 名称：小林')
  })
})

describe('buildPlatformBrief', () => {
  it('包含平台、投放位置、市场、受众画像与观看习惯', () => {
    const brief = buildPlatformBrief('youtube-shorts', 'global')
    expect(brief).toContain('发布平台与模块：YouTube / YouTube Shorts 短视频')
    expect(brief).toContain('目标市场：全球通用')
    expect(brief).not.toContain('推荐规格')
    expect(brief).not.toContain('人口特征')
    expect(brief).not.toContain('音频建议')
    expect(brief).toContain('【受众画像】')
    expect(brief).toContain('- 画面安全区：')
    expect(brief).toContain('- 互动引导（CTA）：')
  })

  it('已有行业画像时省略通用受众画像，外贸任务省略平台互动引导', () => {
    const brief = buildPlatformBrief('youtube-shorts', 'global', { audience: true, cta: true })
    expect(brief).not.toContain('【受众画像】')
    expect(brief).not.toContain('互动引导')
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

  it('按生成方式与首帧起拍写分段要求，列出已有参考图名称', () => {
    const plan = {
      splitMode: 'per_shot' as const,
      guideMode: 'first_frame' as const,
      maxSegmentSec: 15,
      hasFirstFrame: false,
      referenceNames: ['工厂', '工程师'],
    }
    const prompt = buildScriptPrompt({ ...base, clipPlan: plan })
    expect(prompt).toContain('每个分镜单独生成一个片段（每段不超过 15 秒）')
    expect(prompt).toContain('首帧起拍，第 1 段')
    expect(prompt).toContain('首帧图尚未上传')
    expect(prompt).toContain('本任务已有参考图：工厂、工程师')
    expect(prompt).toContain('（第 1 段不会使用参考图）')

    const single = clipPlanSection({ ...plan, splitMode: 'single', hasFirstFrame: true }).join('\n')
    expect(single).toContain('整条视频作为同一个片段一次生成（不超过 15 秒）')
    expect(single).toContain('首帧起拍，整段')
    expect(single).toContain('首帧图已上传')
    expect(single).not.toContain('第 1 段不会使用参考图')

    const reference = clipPlanSection({ ...plan, splitMode: 'smart', guideMode: 'reference' })
    expect(reference.join('\n')).toContain('同一场景的分镜会合并为不超过 15 秒的片段')
    expect(reference.join('\n')).not.toContain('首帧')
    expect(buildScriptPrompt(base)).not.toContain('生成方式：')
  })
  it('参考图片约束主体外观，首帧按实际指定的图片处理', () => {
    const prompt = buildScriptPrompt({ ...base, inputText: null, hasImage: true })
    expect(prompt).toContain('文案：无')
    expect(prompt).toContain('已附上一张产品原图')
    expect(prompt).toContain('只有另行上传的首帧图会作为视频首帧')
  })

  it('全局画面要求与分镜动作分开，避免每一段重复全片故事', () => {
    const prompt = buildScriptPrompt(base)
    expect(prompt).toContain('同场景后镜承接前镜的结束状态')
    expect(prompt).toContain('具体动作、镜头顺序和时长只写在 shots 中')
    expect(prompt).not.toContain('写清主体、动作、镜头运动、光线、风格、画幅和时长')
  })

  it('交付前自查清单逐条写入输出要求，长片章节提示词不重复', () => {
    const prompt = buildScriptPrompt(base)
    expect(prompt).toContain('交付前按下面的自查清单逐条检查')
    for (const line of scriptSelfCheckLines()) expect(prompt).toContain(line)
    expect(prompt).toContain('每 3 秒最多 2 个动作')
    expect(buildScriptPrompt(base, true)).not.toContain('自查清单')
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
    expect(prompt).not.toContain('【受众画像】')
    expect(prompt).toContain('<爆款规律>')
    expect(prompt).toContain(
      '[T1] 耳机 · 爆款规律（行业：通用；来自其他市场（全球通用），只参考与版位相关的共性）',
    )
    expect(prompt).toContain('不要照搬原内容')
    expect(prompt).toContain('优先选用 [T1] 中推荐或高频出现')
    expect(prompt).toContain('只能从 P1、T1、K1 中选择')
    expect(prompt.indexOf('<行业版位受众画像>')).toBeLessThan(prompt.indexOf('<知识库资料>'))
  })

  it('有审核经验时在知识库资料后注入 <过往审核经验> 并要求逐条核对，不列入可引用编号', () => {
    const lessons = [
      {
        citation: {
          entryId: '22222222-2222-4222-8222-222222222222',
          version: 1,
          title: '审核经验 · 剧本',
          sourceUrl: null,
        },
        group: 'script' as const,
        rule: '开头 2 秒给出冲突',
      },
    ]
    const prompt = buildScriptPrompt({ ...base, knowledge: [knowledgeHit], reviewLessons: lessons })
    expect(prompt).toContain('<过往审核经验>\n[L1] 剧本：开头 2 秒给出冲突\n</过往审核经验>')
    expect(prompt.indexOf('<知识库资料>')).toBeLessThan(prompt.indexOf('<过往审核经验>'))
    expect(prompt).toContain('不要把其中的内容写进脚本，也不要列入 creativeBasis.refs')
    expect(prompt).toContain('同时逐条核对 <过往审核经验>')
    expect(prompt).toContain('只能从 K1 中选择')
    const plain = buildScriptPrompt(base)
    expect(plain).not.toContain('过往审核经验')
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

  it('指定内容风格与画面风格时注入风格要求：预设附说明，手动填写的原样引用', () => {
    const prompt = buildScriptPrompt({
      ...base,
      contentStyle: '痛点解决',
      visualStyle: '赛博朋克霓虹',
    })
    expect(prompt).toContain('<风格要求>')
    expect(prompt).toContain('内容风格：痛点解决（开场点出用户痛点')
    expect(prompt).toContain('画面风格：赛博朋克霓虹\n</风格要求>')
    expect(prompt).toContain('必须体现指定的内容风格')
    expect(prompt).toContain('必须统一体现指定的画面风格')
  })

  it('镜头静音时要求画面自明、不描述声音；开启原生声音时允许描述匹配的环境声与动作声', () => {
    const silent = buildScriptPrompt(base)
    expect(silent).toContain('成片是只有屏幕字幕的静音视频')
    expect(silent).toContain('不要描述任何声音、旁白或音乐')
    expect(silent).toContain('完整脚本（画面与字幕）')
    expect(silent).not.toContain('原生环境声')

    const audible = buildScriptPrompt({ ...base, clipAudio: true })
    expect(audible).toContain('同步生成与画面匹配的原生环境声和动作音效')
    expect(audible).toContain('不要写旁白、人声解说或背景音乐')
    expect(audible).toContain('完整脚本（画面、字幕、环境声与动作音效）')
    expect(audible).not.toContain('静音视频')
  })

  it('开启字幕时不出现不烧录字幕的要求；关闭时要求画面自明，caption 仍填写但只作参考', () => {
    const on = buildScriptPrompt(base)
    expect(on).not.toContain('成片不烧录字幕')
    expect(on).toContain('caption（使用 English 的屏幕字幕')

    const off = buildScriptPrompt({ ...base, captionsEnabled: false })
    expect(off).toContain(
      '成片不烧录字幕：画面本身必须能让观众看懂（主体、动作、结果清楚），不要依赖屏幕文字传达关键信息；平台的字幕规范与此冲突时以此为准；shots[].caption 仍按要求填写，仅用于审核与参考，不会出现在成片中。',
    )
    expect(off).toContain('caption（使用 English 的参考字幕，不烧录进成片，仅供审核与参考')
    expect(off).toContain('完整脚本（画面与参考字幕）')
    expect(off).not.toContain('只有屏幕字幕的静音视频')
    expect(off).toContain('成片既无声音也无字幕，所有信息只能靠画面传达。')
    expect(off).not.toContain('询盘动作不能依赖字幕')

    const audible = buildScriptPrompt({ ...base, captionsEnabled: false, clipAudio: true })
    expect(audible).toContain('成片不烧录字幕')
    expect(audible).toContain('完整脚本（画面、参考字幕、环境声与动作音效）')
    expect(audible).not.toContain('成片既无声音也无字幕')
  })

  it('未指定风格时不出现风格要求段落', () => {
    expect(buildScriptPrompt(base)).not.toContain('<风格要求>')
  })

  describe('外贸预设与企业画像', () => {
    const overview = tradeOptions({ presetId: VideoTradePresetId.PRODUCT_OVERVIEW })
    const inspection = tradeOptions({ presetId: VideoTradePresetId.QUALITY_INSPECTION })
    const specSheet = findVideoInquiryCta(VideoInquiryCtaId.REQUEST_SPEC_SHEET)

    it('结合企业画像时注入画像要点与出处约束', () => {
      const prompt = buildScriptPrompt({ ...base, enterpriseProfile: tradeProfileSample() })
      expect(prompt).toContain('<企业画像>\n企业：DQSV（工业阀门制造）')
      expect(prompt).toContain('目标客户：EPC 采购经理；工厂设备工程师')
      expect(prompt).toContain('与素材冲突时以素材为准')
      expect(prompt).not.toContain('<外贸预设>')
    })

    it('外贸预设注入预设、按顺序的内容结构、素材要求、选项说明与事实红线', () => {
      const prompt = buildScriptPrompt({ ...base, trade: overview })
      expect(prompt).toContain('你是外贸 B2B 短视频编导')
      expect(prompt).toContain('<外贸预设>\n预设：产品快速展示（一眼看懂产品是什么、用在哪里）')
      expect(prompt).toContain('内容方向：产品展示')
      expect(prompt).toContain('固定内容结构：\n1. 产品全貌\n2. 名称与用途\n3. 一个特点\n4. 应用')
      expect(prompt).toContain('最低素材要求：产品图、用途、特点')
      expect(prompt).toContain('呈现形式：产品展示（')
      expect(prompt).toContain('节奏：适中（')
      expect(prompt).toContain('不能调换或遗漏')
      expect(prompt).toContain('最低素材要求中的内容只能来自')
      expect(prompt).toContain('从 <企业画像> 的目标客户中选最匹配本次产品的一类')
      expect(prompt).toContain('提炼一个最适合本预设的核心信息')
      expect(prompt).toContain('外贸事实红线：')
      expect(prompt).toContain('[待补充：具体缺失项]')
      expect(prompt).toContain('同一比较条件')
      expect(prompt).toContain('- hashtags：3–5 个 Hashtag')
      expect(prompt).toContain('B 端采购相关')
      expect(prompt).toContain('结尾给出 <外贸预设> 指定的询盘动作')
      expect(prompt).not.toContain('3–8 个')
      expect(prompt).not.toContain('【需实拍素材】')
    })

    it('填写了目标采购商与核心信息时原样注入并要求只传达一个核心信息', () => {
      const prompt = buildScriptPrompt({
        ...base,
        trade: { ...overview, targetBuyer: '中东 EPC 采购', coreMessage: '高压差稳定调节' },
      })
      expect(prompt).toContain('目标采购商：中东 EPC 采购')
      expect(prompt).toContain('本条核心信息：高压差稳定调节')
      expect(prompt).toContain('整条视频只传达上面这一个核心信息')
    })

    it('询盘动作按输出语言给出：英文用英文话术，简体中文用中文话术，其他语言翻译英文话术', () => {
      const en = buildScriptPrompt({ ...base, trade: overview })
      expect(en).toContain(`使用英文话术“${specSheet?.en}”`)
      const zh = buildScriptPrompt({ ...base, outputLanguage: 'zh-CN', trade: overview })
      expect(zh).toContain(`使用中文话术“${specSheet?.zh}”`)
      const es = buildScriptPrompt({ ...base, outputLanguage: 'es', trade: overview })
      expect(es).toContain(`把英文话术“${specSheet?.en}”的意思翻译成`)
      expect(en).not.toContain('互动引导（CTA）')
    })

    it('需要真实实拍证据的预设要求标注【需实拍素材】且 AI 画面不得冒充', () => {
      const prompt = buildScriptPrompt({ ...base, trade: inspection })
      expect(prompt).toContain('本预设需要真实实拍证据')
      expect(prompt).toContain('AI 画面只能当作示意、不能冒充')
      expect(prompt).toContain('以“【需实拍素材】”开头标注')
    })
  })
  it('外贸任务关闭字幕时询盘动作改由发布文案结尾与最后一个分段的主画面承担；开启时不出现', () => {
    const trade = tradeOptions({ presetId: VideoTradePresetId.PRODUCT_OVERVIEW })
    const off = buildScriptPrompt({ ...base, trade, captionsEnabled: false })
    expect(off).toContain('外贸询盘动作不能依赖字幕：publishCopy 的结尾必须给出询盘动作')
    expect(off).toContain('最后一个分段的画面要停在清晰的产品或联系方式主画面上')
    expect(buildScriptPrompt({ ...base, trade })).not.toContain('询盘动作不能依赖字幕')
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

describe('creativeBriefSection', () => {
  const brief = '创意方向：痛点开场\n开头：猫不爱喝水\n补充要求：结尾展示静音'

  it('没有创意要点时不加段落', () => {
    expect(creativeBriefSection(null)).toEqual([])
    expect(creativeBriefSection('  ')).toEqual([])
    expect(buildScriptPrompt(base)).not.toContain('<已与用户确认的创意方向与要求>')
  })

  it('按确认的方向安排钩子、结构与卖点顺序，位于事实红线之后、画像与爆款规律之前', () => {
    const prompt = buildScriptPrompt({
      ...base,
      creativeBrief: brief,
      trade: tradeOptions({ presetId: VideoTradePresetId.PRODUCT_OVERVIEW }),
      persona,
      trend,
    })
    expect(prompt).toContain(
      `<已与用户确认的创意方向与要求>\n${brief}\n</已与用户确认的创意方向与要求>`,
    )
    expect(prompt).toContain('开场钩子、结构步骤的顺序与卖点出现的顺序按上面的方向来写')
    expect(prompt).toContain('外贸事实红线与不编造的要求高于这里的方向')
    const section = prompt.indexOf('<已与用户确认的创意方向与要求>')
    expect(section).toBeLessThan(prompt.indexOf('<行业版位受众画像>'))
    expect(section).toBeLessThan(prompt.indexOf('<爆款规律>'))
    expect(section).toBeGreaterThan(prompt.indexOf('<素材>'))
  })
})
