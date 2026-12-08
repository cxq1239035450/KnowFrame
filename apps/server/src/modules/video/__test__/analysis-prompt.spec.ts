/**
 * @file 视频分析提示词、校验材料与上传工具测试
 * @description 验证分析提示词（视频信息、关注点、关键帧时间点、三个维度与标签要求、不编造与声音推断要求）、输出 JSON Schema、bot 校验材料与入库正文（三个维度、分镜表格、时间码格式与标签取舍），以及上传文件名还原与默认标题。
 */
import {
  buildAnalysisKnowledgeContent,
  buildAnalysisReviewMaterial,
} from '../analysis/analysis-material'
import { ANALYSIS_JSON_SCHEMA, buildAnalysisPrompt } from '../analysis/analysis-prompt'
import { decodeUploadFileName, resolveAnalysisTitle } from '../analysis/analysis-upload'
import { analysisResultSample } from './video-analysis.fixtures'

const result = analysisResultSample()

describe('buildAnalysisPrompt', () => {
  it('包含视频信息、关注点、各关键帧时间点与分析要求', () => {
    const prompt = buildAnalysisPrompt({
      title: '竞品 A',
      sourceUrl: 'https://example.com/v',
      note: '重点看开头',
      probe: { durationSec: 10, width: 720, height: 1280 },
      frameTimes: [1.25, 3.75],
    })
    expect(prompt).toContain('标题：竞品 A')
    expect(prompt).toContain('时长：10 秒')
    expect(prompt).toContain('分辨率：720×1280')
    expect(prompt).toContain('<关注点>\n重点看开头\n</关注点>')
    expect(prompt).toContain('第 1 张：0:01.3')
    expect(prompt).toContain('第 2 张：0:03.8')
    expect(prompt).toContain('必须在 0 到 10 秒之内')
    expect(prompt).toContain('听不到声音')
    expect(prompt).toContain('不要编造')
    expect(prompt).toContain('product（产品维度）')
    expect(prompt).toContain('script（剧本维度）')
    expect(prompt).toContain('storyboard（分镜维度）')
    expect(prompt).toContain('tags：10–20 个简体中文短标签')
  })

  it('时长未知且没有关注点时如实说明', () => {
    const prompt = buildAnalysisPrompt({
      title: 't',
      sourceUrl: null,
      note: null,
      probe: { durationSec: null, width: null, height: null },
      frameTimes: [0],
    })
    expect(prompt).toContain('时长：未知')
    expect(prompt).not.toContain('<关注点>\n')
  })

  it('输出 JSON Schema 由共享 schema 生成，列出全部必填字段', () => {
    expect(ANALYSIS_JSON_SCHEMA).toMatchObject({ type: 'object' })
    expect(ANALYSIS_JSON_SCHEMA.required).toEqual(
      expect.arrayContaining(['summary', 'product', 'script', 'storyboard', 'tags', 'takeaways']),
    )
    expect(ANALYSIS_JSON_SCHEMA).toMatchObject({
      properties: { tags: { minItems: 10, maxItems: 20 } },
    })
  })
})

describe('分析校验材料与入库正文', () => {
  const document = {
    title: '竞品 A',
    sourceUrl: null,
    note: '重点看开头',
    durationSec: 10,
    width: 720,
    height: 1280,
    result,
  }

  it('校验材料按三个维度组织，段落与镜头带 [T] 时间码，附标签，并说明关键帧时间点与声音为推断', () => {
    const material = buildAnalysisReviewMaterial({ ...document, frameTimes: [1.25, 3.75] })
    expect(material).toContain('### 产品\n- 产品：某品牌风扇；品类：小家电\n- 卖点：\n  1. 静音')
    expect(material).toContain('  - [T0:00–0:03] 钩子：提出痛点')
    expect(material).toContain('  - [T0:03–0:08] 卖点：展示功能')
    expect(material).toContain('| [T0:00–0:03] | 近景 | 固定 | 人物流汗 | 热到不想上班？ | 硬切 |')
    expect(material).toContain('| [T0:03–0:08] | 特写 | 推 | 风扇转动 | — | — |')
    expect(material).toContain('### 内容标签\n痛点引入、提问式开场')
    expect(material).toContain('- 行动引导：点击购物车')
    expect(material).toContain('2 张关键帧（时间点：0:01.3、0:03.8）')
    expect(material).toContain('声音部分为推断')
    expect(material).toContain('用户关注点：重点看开头')
    expect(material).toContain('2. 字幕放在安全区')
  })

  it('入库正文是可读的 Markdown，时间码不带校验编号，不含标签', () => {
    const content = buildAnalysisKnowledgeContent(document)
    expect(content.startsWith('# 视频分析：竞品 A')).toBe(true)
    expect(content).toContain('来源链接：无（用户上传）')
    expect(content).toContain('- 叙事结构：\n  - 0:00–0:03 钩子：提出痛点')
    expect(content).toContain('## 分镜\n| 时间 | 景别 | 运镜 | 画面 | 字幕/口播 | 转场 |')
    expect(content).toContain('| 0:03–0:08 | 特写 | 推 | 风扇转动 | — | — |')
    expect(content).toContain('## 风险与不建议照搬\n无')
    expect(content).not.toContain('[T')
    expect(content).not.toContain('内容标签')
  })

  it('未出现产品时说明没有产品，表格单元格中的竖线与换行被转义', () => {
    const shot = { ...result.storyboard.shots[0]!, visual: '左|右\n两栏' }
    const content = buildAnalysisKnowledgeContent({
      ...document,
      result: {
        ...result,
        product: {
          ...result.product,
          present: false,
          name: null,
          category: null,
          sellingPoints: [],
        },
        storyboard: { ...result.storyboard, shots: [shot] },
      },
    })
    expect(content).toContain('## 产品\n- 视频中没有出现明确的产品\n- 呈现方式：')
    expect(content).toContain('| 左\\|右 两栏 |')
  })

  it('段落与镜头有小数秒时时间码精确到 0.1 秒', () => {
    const segment = { ...result.script.structure[0]!, endSec: 1.3 }
    const material = buildAnalysisReviewMaterial({
      ...document,
      frameTimes: [0.6],
      result: { ...result, script: { ...result.script, structure: [segment] } },
    })
    expect(material).toContain('  - [T0:00.0–0:01.3] 钩子：提出痛点')
  })
})

describe('上传工具', () => {
  it('把 multer 按 latin1 解出的中文文件名还原为 UTF-8，无法还原时保留原值', () => {
    const latin1 = Buffer.from('竞品视频.mp4', 'utf8').toString('latin1')
    expect(decodeUploadFileName(latin1)).toBe('竞品视频.mp4')
    expect(decodeUploadFileName('clip.mp4')).toBe('clip.mp4')
    expect(decodeUploadFileName('caf\u00e9.mp4')).toBe('caf\u00e9.mp4')
    expect(decodeUploadFileName(undefined)).toBeUndefined()
  })

  it('标题优先用填写值，其次去掉扩展名的文件名，最后用日期', () => {
    const now = new Date('2026-03-04T10:00:00Z')
    expect(resolveAnalysisTitle(' 我的\n标题 ', 'a.mp4', now)).toBe('我的 标题')
    expect(resolveAnalysisTitle(undefined, 'demo clip.mov', now)).toBe('demo clip')
    expect(resolveAnalysisTitle(undefined, undefined, now)).toBe('参考视频 2026-03-04')
    expect(resolveAnalysisTitle(undefined, '.mp4', now)).toBe('参考视频 2026-03-04')
    expect(resolveAnalysisTitle('x'.repeat(200), undefined, now)).toHaveLength(120)
  })
})
