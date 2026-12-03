/**
 * @file 分镜、字幕与质检测试
 * @description 验证脚本拆分、时长估算、SRT 时间轴与质检规则。
 */
import { QcIssueType } from '@knowframe/shared'
import { evaluateQc, formatTimecode } from '../post/qc'
import { buildSrt, formatSrtTime } from '../post/subtitles'
import { MAX_SCENE_SEC, MIN_SCENE_SEC, buildStoryboard } from '../script/storyboard'

describe('buildStoryboard', () => {
  it('按句拆分镜头，并把时长限制在上下限之间', () => {
    const scenes = buildStoryboard(`短句。${'长'.repeat(100)}！\n二十个字二十个字二十个字二十个字二十个字？`)
    expect(scenes).toHaveLength(3)
    expect(scenes.map(s => s.index)).toEqual([0, 1, 2])
    expect(scenes[0]!.durationSec).toBe(MIN_SCENE_SEC)
    expect(scenes[1]!.durationSec).toBe(MAX_SCENE_SEC)
    expect(scenes[2]!.durationSec).toBe(4)
  })
})

describe('buildSrt', () => {
  it('按分镜时长累加时间轴', () => {
    const srt = buildSrt([
      { index: 0, description: '', narration: '第一句', durationSec: 2.5 },
      { index: 1, description: '', narration: '第二句', durationSec: 3 },
    ])
    expect(srt).toContain('1\n00:00:00,000 --> 00:00:02,500\n第一句')
    expect(srt).toContain('2\n00:00:02,500 --> 00:00:05,500\n第二句')
  })

  it('formatSrtTime 支持小时位', () => {
    expect(formatSrtTime(3661.25)).toBe('01:01:01,250')
  })
})

describe('evaluateQc', () => {
  const scene = (narration: string, durationSec: number) => ({ index: 0, description: '', narration, durationSec })

  it('无问题时满分通过', () => {
    expect(evaluateQc({ storyboard: [scene('旁白', 4)], subtitles: 'x', voiceoverDurationSec: 4.2 })).toEqual({
      score: 100,
      passed: true,
      issues: [],
    })
  })

  it('时长偏差超过阈值、缺少旁白、字幕为空时分别扣分', () => {
    const report = evaluateQc({
      storyboard: [scene('', 4), { ...scene('有旁白', 6), index: 1 }],
      subtitles: ' ',
      voiceoverDurationSec: 5,
    })
    expect(report.passed).toBe(false)
    expect(report.score).toBe(40)
    expect(report.issues.map(i => i.type)).toEqual([QcIssueType.CONTENT, QcIssueType.TIMING, QcIssueType.SUBTITLE])
  })

  it('formatTimecode 输出 HH:MM:SS', () => {
    expect(formatTimecode(65.9)).toBe('00:01:05')
  })
})
