/**
 * @file 视频分析结果规范化测试
 * @description 验证叙事段落与分镜镜头的时间码钳制、排序与丢弃，镜头缺省字段的补全，未出现产品时清空名称与卖点，运镜维度的清理与必填，补充维度只保留所选维度（去重、固定顺序、突出程度兜底），标签去 #、去重与截取上限，文字与列表的截断，时长未知时的处理，结果不可用时抛出 AnalysisResultError，以及读取早期保存结果时补齐默认值。
 */
import { AspectProminence, VIDEO_ANALYSIS_TAGS_MAX, VideoAnalysisAspect } from '@knowframe/shared'
import {
  AnalysisResultError,
  normalizeAnalysisResult,
  normalizeAspects,
  normalizeCameraWork,
  normalizeSegments,
  normalizeShots,
  normalizeTags,
  readStoredResult,
} from '../analysis/analysis-normalize'
import { ANALYSIS_TAGS, analysisResultSample } from './video-analysis.fixtures'

describe('normalizeSegments', () => {
  it('钳制到 [0, 时长]、按开始时间排序，丢弃非法、零时长与空描述的段落', () => {
    expect(
      normalizeSegments(
        [
          { startSec: 8, endSec: 15, purpose: '结尾', description: '引导关注' },
          { startSec: -2, endSec: '3.04', purpose: '', description: '开场' },
          { startSec: 'x', endSec: 4, purpose: 'a', description: 'b' },
          { startSec: 12, endSec: 14, purpose: 'a', description: '超出时长' },
          { startSec: 4, endSec: 6, purpose: 'a', description: '   ' },
          'not an object',
        ],
        10,
      ),
    ).toEqual([
      { startSec: 0, endSec: 3, purpose: '未标注', description: '开场' },
      { startSec: 8, endSec: 10, purpose: '结尾', description: '引导关注' },
    ])
  })

  it('时长未知时只钳制下界，不是数组时返回空', () => {
    expect(
      normalizeSegments([{ startSec: 0, endSec: 120, purpose: 'a', description: 'b' }], null),
    ).toEqual([{ startSec: 0, endSec: 120, purpose: 'a', description: 'b' }])
    expect(normalizeSegments('x', 10)).toEqual([])
  })
})

describe('normalizeShots', () => {
  it('补全缺省景别与运镜，空字幕与转场为 null，丢弃没有画面的镜头并排序', () => {
    expect(
      normalizeShots(
        [
          { startSec: 4, endSec: 6, shotSize: '特写', camera: '推', visual: '产品', caption: ' ' },
          { startSec: 0, endSec: 4, visual: '开场', caption: '你好', transition: '硬切' },
          { startSec: 6, endSec: 8, shotSize: '中景', camera: '固定', visual: '' },
        ],
        10,
      ),
    ).toEqual([
      {
        startSec: 0,
        endSec: 4,
        shotSize: '无法判断',
        camera: '无法判断',
        visual: '开场',
        caption: '你好',
        transition: '硬切',
      },
      {
        startSec: 4,
        endSec: 6,
        shotSize: '特写',
        camera: '推',
        visual: '产品',
        caption: null,
        transition: null,
      },
    ])
  })
})

describe('normalizeTags', () => {
  it('去掉 # 与多余空白、去重、跳过非字符串，最多保留上限个数', () => {
    expect(normalizeTags(['#种草', '种草', ' 真人  出镜 ', 3, '', '##开箱'])).toEqual([
      '种草',
      '真人 出镜',
      '开箱',
    ])
    const many = Array.from({ length: VIDEO_ANALYSIS_TAGS_MAX + 5 }, (_, i) => `标签${i}`)
    expect(normalizeTags(many)).toHaveLength(VIDEO_ANALYSIS_TAGS_MAX)
    expect(normalizeTags(['x'.repeat(30)])).toEqual(['x'.repeat(20)])
  })
})

describe('normalizeAnalysisResult', () => {
  it('规整后通过共享 schema 校验，段落与镜头按时间排序', () => {
    const sample = analysisResultSample()
    const result = normalizeAnalysisResult(
      {
        ...sample,
        script: { ...sample.script, structure: [...sample.script.structure].reverse() },
        storyboard: { ...sample.storyboard, shots: [...sample.storyboard.shots].reverse() },
      },
      10,
    )
    expect(result).toEqual(sample)
  })

  it('未出现产品时清空名称、品类与卖点；缺少 present 时按是否有名称判断', () => {
    const sample = analysisResultSample()
    const absent = normalizeAnalysisResult(
      { ...sample, product: { ...sample.product, present: false } },
      10,
    )
    expect(absent.product).toMatchObject({
      present: false,
      name: null,
      category: null,
      sellingPoints: [],
    })
    const withoutFlag = { ...sample.product, present: undefined }
    expect(normalizeAnalysisResult({ ...sample, product: withoutFlag }, 10).product.present).toBe(
      true,
    )
  })

  it('超长文字截断，列表截取上限条数', () => {
    const result = normalizeAnalysisResult(
      {
        ...analysisResultSample(),
        summary: 'a'.repeat(3000),
        takeaways: Array.from({ length: 15 }, (_, i) => `t${i}`),
      },
      10,
    )
    expect(result.summary).toHaveLength(2000)
    expect(result.takeaways).toHaveLength(10)
  })

  it('不是对象、缺少必填内容、没有有效段落或镜头、标签不足时抛出 AnalysisResultError', () => {
    const sample = analysisResultSample()
    expect(() => normalizeAnalysisResult('text', 10)).toThrow(AnalysisResultError)
    expect(() => normalizeAnalysisResult({ ...sample, summary: '' }, 10)).toThrow('分析结果不完整')
    const script = { ...sample.script, structure: [{ startSec: 20, endSec: 30 }] }
    expect(() => normalizeAnalysisResult({ ...sample, script }, 10)).toThrow(AnalysisResultError)
    const storyboard = { ...sample.storyboard, shots: 'none' }
    expect(() => normalizeAnalysisResult({ ...sample, storyboard }, 10)).toThrow(
      AnalysisResultError,
    )
    const tags = [...ANALYSIS_TAGS.slice(1), ANALYSIS_TAGS[1]]
    expect(() => normalizeAnalysisResult({ ...sample, tags }, 10)).toThrow(AnalysisResultError)
    expect(() => normalizeAnalysisResult({ ...sample, product: null }, 10)).toThrow(
      AnalysisResultError,
    )
  })
})

describe('运镜与补充维度', () => {
  it('运镜手法去掉缺名称或用法的项，拍摄方式为空时写无法判断', () => {
    expect(
      normalizeCameraWork({
        summary: ' 推镜为主 ',
        shooting: '',
        techniques: [{ name: '推镜', usage: '卖点段' }, { name: '', usage: 'x' }, 'bad'],
      }),
    ).toEqual({
      summary: '推镜为主',
      shooting: '无法从关键帧判断',
      techniques: [{ name: '推镜', usage: '卖点段' }],
    })
  })

  it('新分析缺少运镜结论时抛出 AnalysisResultError', () => {
    const sample = analysisResultSample()
    expect(() => normalizeAnalysisResult({ ...sample, cameraWork: undefined }, 10)).toThrow(
      AnalysisResultError,
    )
  })

  it('补充维度只保留所选维度，每个维度一条，按固定顺序，突出程度无法识别时为一般', () => {
    const items = [
      { aspect: 'virality', prominence: 'high', summary: '共鸣强', points: ['a'] },
      { aspect: 'pacing', prominence: 'very', summary: '快节奏', points: Array(12).fill('p') },
      { aspect: 'virality', prominence: 'low', summary: '重复', points: [] },
      { aspect: 'performer', prominence: 'high', summary: '未选择', points: [] },
      { aspect: 'audiovisual', prominence: 'high', summary: ' ', points: [] },
      { aspect: 'unknown', prominence: 'high', summary: 'x', points: [] },
    ]
    const selected = [
      VideoAnalysisAspect.AUDIOVISUAL,
      VideoAnalysisAspect.PACING,
      VideoAnalysisAspect.VIRALITY,
    ]
    const result = normalizeAspects(items, selected)
    expect(result.map(item => [item.aspect, item.prominence])).toEqual([
      [VideoAnalysisAspect.PACING, AspectProminence.MEDIUM],
      [VideoAnalysisAspect.VIRALITY, AspectProminence.HIGH],
    ])
    expect(result[0]?.points).toHaveLength(8)
    expect(normalizeAspects(items, [])).toEqual([])
  })

  it('整体规范化时按所选维度过滤补充维度', () => {
    const sample = analysisResultSample()
    const result = normalizeAnalysisResult(sample, 10, [VideoAnalysisAspect.VIRALITY])
    expect(result.aspects.map(item => item.aspect)).toEqual([VideoAnalysisAspect.VIRALITY])
  })

  it('读取早期保存的结果时补齐运镜与补充维度，结构不兼容时返回 null', () => {
    const { cameraWork: _cameraWork, aspects: _aspects, ...legacy } = analysisResultSample()
    expect(readStoredResult(legacy)).toMatchObject({ cameraWork: null, aspects: [] })
    expect(readStoredResult(null)).toBeNull()
    expect(readStoredResult({ ...legacy, summary: '' })).toBeNull()
  })
})
