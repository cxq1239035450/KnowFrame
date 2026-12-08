/**
 * @file 用户画像结果规范化测试
 * @description 验证文字去空白截断、列表去空去重、缺失描述写“无法判断”、无效置信度按 low，依据只保留提供的视频链接（归一化比对后替换为原链接），以及缺少概述或依据时抛出 PersonaProfileError。
 */
import { PersonaConfidence } from '@knowframe/shared'
import {
  normalizePersonaProfile,
  PersonaProfileError,
  UNKNOWN_TEXT,
} from '../personas/audience-persona-normalize'

const URL_A = 'https://www.tiktok.com/@acme/video/1'

const raw = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  summary: '  年轻用户  ',
  ageRange: '',
  genderSkew: '女性略多',
  regions: ['美国', '美国', '', 3],
  languages: ['英语'],
  interests: 'not a list',
  painPoints: [],
  contentPreferences: [],
  tone: '轻松',
  confidence: 'very-high',
  evidence: [
    { url: `${URL_A}?utm_source=x`, note: '评论问价格' },
    { url: URL_A, note: '重复' },
    { url: 'https://evil.example.com/v', note: '编造' },
  ],
  caveats: ['样本少'],
  ...overrides,
})

describe('normalizePersonaProfile', () => {
  it('规整画像并只保留提供的视频链接作为依据', () => {
    const profile = normalizePersonaProfile(raw(), [URL_A])
    expect(profile).toMatchObject({
      summary: '年轻用户',
      ageRange: UNKNOWN_TEXT,
      genderSkew: '女性略多',
      regions: ['美国'],
      interests: [],
      confidence: PersonaConfidence.LOW,
      evidence: [{ url: URL_A, note: '评论问价格' }],
    })
  })

  it('缺少概述、没有可用依据或不是对象时抛出 PersonaProfileError', () => {
    expect(() => normalizePersonaProfile(raw({ summary: ' ' }), [URL_A])).toThrow(
      PersonaProfileError,
    )
    expect(() => normalizePersonaProfile(raw(), ['https://other.example.com'])).toThrow(
      PersonaProfileError,
    )
    expect(() => normalizePersonaProfile('oops', [URL_A])).toThrow(PersonaProfileError)
  })
})
