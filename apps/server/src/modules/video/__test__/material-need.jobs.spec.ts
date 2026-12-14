/**
 * @file 素材拓展纯函数测试
 * @description 验证素材拓展的确定性 jobId 与参考图 id、目标镜头校验（不存在或需实拍）、可用镜头过滤、资源名称避开已有名称与非目标镜头正文，以及绑定到镜头时补引用、跳过需实拍 / 同名 / 已绑定的镜头。
 */
import type { VideoShot } from '@knowframe/shared'
import {
  bindMaterialToShots,
  eligibleShotIndexes,
  materialImageId,
  materialImageJobId,
  materialProposalJobId,
  materialResourceName,
  shotIndexesIssue,
} from '../materials/material-need.jobs'

const shot = (visual: string, extra: Partial<VideoShot> = {}): VideoShot => ({
  startSec: 0,
  endSec: 3,
  visual,
  caption: '',
  ...extra,
})

const SHOTS = [shot('城市街头'), shot('【需实拍素材】车间'), shot('办公桌')]
const resource = {
  kind: 'scene' as const,
  name: '夜景',
  imageId: 'a1b2c3d4-0000-4000-8000-000000000001',
}

describe('material-need.jobs', () => {
  it('jobId 不含冒号且确定，参考图 id 随生成次数变化', () => {
    expect(materialProposalJobId('g', 2)).toBe('g-materials-propose-2')
    expect(materialImageJobId('n', 1)).toBe('n-image-1')
    const id = materialImageId('n', 1)
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(materialImageId('n', 1)).toBe(id)
    expect(materialImageId('n', 2)).not.toBe(id)
  })

  it('目标镜头不存在或需实拍时给出原因', () => {
    expect(shotIndexesIssue(SHOTS, [0, 2])).toBeUndefined()
    expect(shotIndexesIssue(SHOTS, [1])).toContain('镜头 2 标注为需实拍素材')
    expect(shotIndexesIssue(SHOTS, [5])).toContain('镜头 6 不存在')
    expect(eligibleShotIndexes(SHOTS, [2, 1, 9, 0, 2])).toEqual([2, 0])
  })

  it('资源名称避开已有名称与非目标镜头正文', () => {
    expect(materialResourceName('夜景', new Set(), ['办公桌'])).toBe('夜景')
    expect(materialResourceName('夜景', new Set(['夜景']), [])).toBe('夜景（AI）')
    expect(materialResourceName('桌', new Set(), ['办公桌'])).toBe('桌（AI）')
    expect(materialResourceName('夜景', new Set(['夜景', '夜景（AI）']), [])).toBe('夜景（AI2）')
  })

  it('绑定时补引用，跳过需实拍、不存在与同名的镜头，已绑定的不重复', () => {
    const shots = [
      ...SHOTS,
      shot('夜景街头', {
        resources: [{ ...resource, imageId: 'a1b2c3d4-0000-4000-8000-000000000002' }],
      }),
    ]
    const result = bindMaterialToShots(shots, [0, 1, 3, 7], resource)
    expect(result.bound).toEqual([0])
    expect(result.shots[0]).toMatchObject({
      visual: '城市街头（画面参考：夜景）',
      resources: [resource],
    })
    expect(result.shots[1]).toBe(shots[1])
    expect(result.skipped).toEqual([
      '镜头 2已标注为需实拍素材',
      '镜头 4已有同名资源',
      '镜头 8已不存在',
    ])
    const again = bindMaterialToShots(result.shots, [0], resource)
    expect(again.bound).toEqual([0])
    expect(again.shots[0]).toBe(result.shots[0])
  })
})
