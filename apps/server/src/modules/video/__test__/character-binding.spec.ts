/**
 * @file 角色资源绑定测试
 * @description 验证按分镜画面描述中的角色名称绑定人物资源：只绑定提到名称的分镜、不重复添加、沿用已有的同名同图资源、已有同名资源指向其他图片时保留用户绑定、更长的已有资源名称优先匹配、资源总数不超过上限、跳过调用方指定的分镜，没有变化时原样返回。
 */
import { VIDEO_MAX_REFERENCE_IMAGES, VideoResourceKind, type VideoShot } from '@knowframe/shared'
import { bindCharacterResources } from '../references/character-binding'

const LIN = '11111111-1111-4111-8111-111111111111'
const WANG = '22222222-2222-4222-8222-222222222222'
const OTHER = '33333333-3333-4333-8333-333333333333'

const shot = (visual: string, resources?: VideoShot['resources']): VideoShot => ({
  startSec: 0,
  endSec: 5,
  visual,
  caption: '',
  ...(resources && { resources }),
})

describe('bindCharacterResources', () => {
  it('只给提到角色名称的分镜添加人物资源', () => {
    const shots = [shot('小林走进车间'), shot('产品特写'), shot('小林和王工握手')]
    const bound = bindCharacterResources(shots, [
      { name: '小林', imageId: LIN },
      { name: '王工', imageId: WANG },
    ])
    expect(bound.map(item => item.resources?.map(resource => resource.name))).toEqual([
      ['小林'],
      undefined,
      ['小林', '王工'],
    ])
    expect(bound[0]?.resources?.[0]).toEqual({
      kind: VideoResourceKind.PERSON,
      name: '小林',
      imageId: LIN,
    })
    expect(bound[1]).toBe(shots[1])
  })

  it('重复绑定不产生重复资源，没有变化时原样返回', () => {
    const once = bindCharacterResources([shot('小林微笑')], [{ name: '小林', imageId: LIN }])
    const twice = bindCharacterResources(once, [{ name: '小林', imageId: LIN }])
    expect(twice).toBe(once)
    expect(twice[0]?.resources).toHaveLength(1)
  })

  it('任务中已有同名资源指向其他图片时保留用户的绑定', () => {
    const existing = { kind: VideoResourceKind.PROP, name: '小林', imageId: OTHER }
    const shots = [shot('小林登场', [existing]), shot('小林转身')]
    const bound = bindCharacterResources(shots, [{ name: '小林', imageId: LIN }])
    expect(bound).toBe(shots)
  })

  it('沿用已有的同名同图资源（含文件名），给其他提到名称的分镜补上', () => {
    const existing = {
      kind: VideoResourceKind.PERSON,
      name: '小林',
      imageId: LIN,
      fileName: 'lin.png',
    }
    const bound = bindCharacterResources(
      [shot('小林登场', [existing]), shot('小林转身')],
      [{ name: '小林', imageId: LIN }],
    )
    expect(bound[1]?.resources).toEqual([existing])
  })

  it('更长的已有资源名称优先匹配，不把其中包含的角色名单独绑定', () => {
    const badge = { kind: VideoResourceKind.PROP, name: '小林的工牌', imageId: OTHER }
    const shots = [shot('镜头推近小林的工牌', [badge])]
    expect(bindCharacterResources(shots, [{ name: '小林', imageId: LIN }])).toBe(shots)
  })

  it('任务资源总数达到上限时不再添加新名称', () => {
    const full = Array.from({ length: VIDEO_MAX_REFERENCE_IMAGES }, (_, i) => ({
      kind: VideoResourceKind.PROP,
      name: `道具${i}`,
      imageId: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    }))
    const shots = [shot('道具0 旁边站着小林', full)]
    expect(bindCharacterResources(shots, [{ name: '小林', imageId: LIN }])).toBe(shots)
  })

  it('跳过调用方指定的分镜（首帧起拍的第 1 段）', () => {
    const shots = [shot('小林走进车间'), shot('小林微笑')]
    const bound = bindCharacterResources(shots, [{ name: '小林', imageId: LIN }], new Set([0]))
    expect(bound[0]).toBe(shots[0])
    expect(bound[1]?.resources?.map(resource => resource.name)).toEqual(['小林'])
  })
})
