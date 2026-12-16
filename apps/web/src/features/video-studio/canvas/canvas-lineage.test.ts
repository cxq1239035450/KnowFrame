/**
 * @file 画布素材血缘、故事板文案摘要与镜头批注计算测试
 * @description 验证参考图编号查找、悬停素材时的上下游镜头/分段高亮命中、故事板字幕优先排版、审核建议与失败素材按镜头贴身归集，以及三次贝塞尔连线路径。
 */
import { describe, expect, it } from 'vitest'
import {
  VideoContinuation,
  VideoMaterialNeedStatus,
  VideoReferenceOrigin,
  VideoResourceKind,
  type VideoMaterialNeed,
  type VideoReferenceImage,
  type VideoShot,
} from '@knowframe/shared'
import type { ScriptSuggestion } from '../script-review'
import { buildCanvasSegments } from './canvas-segments'
import {
  buildAssetLookup,
  buildShotPins,
  cubicWirePath,
  segmentsUsingAsset,
  shotBoundAssets,
  shotsUsingAsset,
  summarizeShotCopy,
} from './canvas-lineage'

const REF_1 = '11111111-1111-4111-8111-111111111111'
const REF_2 = '22222222-2222-4222-8222-222222222222'

const references: VideoReferenceImage[] = [
  {
    id: REF_1,
    name: '日间化工车间',
    imageUrl: '/media/r1.jpg',
    origin: VideoReferenceOrigin.UPLOAD,
  } as VideoReferenceImage,
  {
    id: REF_2,
    name: '',
    imageUrl: '/media/r2.jpg',
    origin: VideoReferenceOrigin.AI_GENERATED,
  } as VideoReferenceImage,
]

describe('canvas-lineage', () => {
  it('构建参考图索引并标注 R 编号与 AI 来源', () => {
    const lookup = buildAssetLookup(references)
    expect(lookup.get(REF_1)).toMatchObject({
      code: 'R1',
      label: '日间化工车间',
      isAiGenerated: false,
    })
    expect(lookup.get(REF_2)).toMatchObject({
      code: 'R2',
      label: '参考图 2',
      isAiGenerated: true,
    })
  })

  it('按资源配图和关键帧 entryGuide 识别关联镜头与分段', () => {
    const shots: VideoShot[] = [
      {
        startSec: 0,
        endSec: 5,
        visual: '日间化工车间全景',
        caption: 'Harsh Reactor Shutdown?',
        resources: [{ kind: VideoResourceKind.SCENE, name: '日间化工车间', imageId: REF_1 }],
      },
      {
        startSec: 5,
        endSec: 10,
        visual: '特写',
        caption: 'Zero Leakage',
        entryGuide: REF_2,
        startNewGroup: true,
      },
      {
        startSec: 10,
        endSec: 15,
        visual: '收尾',
        caption: 'Contact Us',
        entryGuide: VideoContinuation.TAIL,
      },
    ]
    const segments = buildCanvasSegments(shots)
    const lookup = buildAssetLookup(references)
    expect([...shotsUsingAsset(shots, REF_1)]).toEqual([0])
    expect([...shotsUsingAsset(shots, REF_2)]).toEqual([1])
    expect([...segmentsUsingAsset(segments, REF_2)]).toEqual(['seg-1'])
    expect(shotBoundAssets(shots[0]!, lookup).map(a => a.code)).toEqual(['R1'])
    expect(shotBoundAssets(shots[1]!, lookup).map(a => a.code)).toEqual(['R2'])
    expect(shotBoundAssets(shots[2]!, lookup)).toEqual([])
  })

  it('故事板文案采用字幕优先，剥离 Starting frame 前缀退居二级摘要', () => {
    expect(
      summarizeShotCopy({
        caption: ' Tight Shutoff in 0.5s ',
        visual: 'Starting frame: Medium-wide vertical shot inside a chemical plant',
      }),
    ).toEqual({
      headline: 'Tight Shutoff in 0.5s',
      subline: 'Medium-wide vertical shot inside a chemical plant',
      hasCaption: true,
    })
    expect(summarizeShotCopy({ caption: ' ', visual: 'Opening frame: Close-up valve' })).toEqual({
      headline: 'Close-up valve',
      hasCaption: false,
    })
  })

  it('将待处理审核建议与失败/运行中 AI 素材贴身归集到对应镜头', () => {
    const suggestions = [
      {
        category: 'camera',
        label: '运镜节奏',
        detail: 'S1 与 S2 切换过急',
        shotNumbers: [1, 2],
      },
    ] as unknown as ScriptSuggestion[]
    const needs = [
      {
        id: 'n1',
        name: '密封面剖面图',
        status: VideoMaterialNeedStatus.FAILED,
        shotIndexes: [0, 1],
      },
      {
        id: 'n2',
        name: '车间远景',
        status: VideoMaterialNeedStatus.GENERATING,
        shotIndexes: [2],
      },
    ] as unknown as VideoMaterialNeed[]
    const pins = buildShotPins(3, suggestions, needs)
    expect(pins.get(0)?.suggestions).toHaveLength(1)
    expect(pins.get(0)?.failedNeeds.map(n => n.name)).toEqual(['密封面剖面图'])
    expect(pins.get(2)?.runningNeeds.map(n => n.name)).toEqual(['车间远景'])
  })

  it('生成平滑的三次贝塞尔连线路径', () => {
    const path = cubicWirePath({ x: 300, y: 120 }, { x: 332, y: 240 })
    expect(path).toBe('M 300 120 C 324 120, 308 240, 332 240')
  })
})
