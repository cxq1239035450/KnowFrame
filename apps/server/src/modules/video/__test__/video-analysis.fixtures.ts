/**
 * @file 视频分析测试样例
 * @description 供视频分析单元测试共用的合法分析结果样例（剧本、运镜、产品、分镜 + 视听包装与爆款因素两个补充维度 + 10 个内容标签，时长按 10 秒），各测试在此基础上覆盖个别字段构造边界情况。
 */
import { AspectProminence, VideoAnalysisAspect, type VideoAnalysisResult } from '@knowframe/shared'

export const ANALYSIS_TAGS = [
  '痛点引入',
  '提问式开场',
  '大字幕',
  '真人演示',
  '产品特写',
  '快节奏',
  '竖屏',
  '年轻用户',
  '日用好物',
  '行动引导',
]

export function analysisResultSample(): VideoAnalysisResult {
  return {
    summary: '概述',
    product: {
      present: true,
      name: '某品牌风扇',
      category: '小家电',
      sellingPoints: ['静音', '便携'],
      presentation: '第 3 秒特写演示',
      scenarios: '办公桌面',
      audience: '年轻用户',
    },
    script: {
      theme: '夏天办公降温',
      hook: { description: '提问式开场', techniques: ['提问'] },
      structure: [
        { startSec: 0, endSec: 3, purpose: '钩子', description: '提出痛点' },
        { startSec: 3, endSec: 8, purpose: '卖点', description: '展示功能' },
      ],
      copywriting: '短句口播',
      callToAction: '点击购物车',
    },
    cameraWork: {
      summary: '固定机位开场，卖点段推镜到特写',
      shooting: '手机竖屏，固定机位',
      techniques: [{ name: '推镜', usage: '0:03 起推到风扇特写' }],
    },
    storyboard: {
      shots: [
        {
          startSec: 0,
          endSec: 3,
          shotSize: '近景',
          camera: '固定',
          visual: '人物流汗',
          caption: '热到不想上班？',
          transition: '硬切',
        },
        {
          startSec: 3,
          endSec: 8,
          shotSize: '特写',
          camera: '推',
          visual: '风扇转动',
          caption: null,
          transition: null,
        },
      ],
      style: '竖屏',
      audio: '推断有背景音乐',
      pacing: '2 秒一个镜头',
    },
    aspects: [
      {
        aspect: VideoAnalysisAspect.AUDIOVISUAL,
        prominence: AspectProminence.MEDIUM,
        summary: '大字幕配轻快音乐',
        points: ['字幕放在上方安全区'],
      },
      {
        aspect: VideoAnalysisAspect.VIRALITY,
        prominence: AspectProminence.HIGH,
        summary: '痛点共鸣强，评论区讨论多',
        points: ['开头提问引发评论', '结尾引导关注'],
      },
    ],
    tags: [...ANALYSIS_TAGS],
    takeaways: ['前 3 秒抛出问题', '字幕放在安全区'],
    risks: [],
  }
}
