/**
 * @file 分镜资源与正文联动测试
 * @description 检查跨镜头绑定、同名编辑、草稿恢复与审核请求。文件关联不得影响字幕或替换原文选区。
 */
import {
  videoResourceCatalog,
  syncShotResources,
  VIDEO_MAX_SHOT_VISUAL,
  VideoResourceKind,
  type VideoShotResource,
} from '@knowframe/shared'
import { expect, it } from 'vitest'
import { resourceIssue, saveResourceBinding } from './shot-resources'
import {
  buildRenderRequest,
  chainShots,
  removeShot,
  toShotDrafts,
  updateShot,
  type ShotDraft,
} from './shots'

const person: VideoShotResource = {
  name: '女生',
  kind: VideoResourceKind.PERSON,
  imageId: '1c5b0f9c-280b-4780-a49d-0f7afb8ec7c6',
  fileName: '演员.png',
}
const keyboard: VideoShotResource = {
  name: '机械键盘',
  kind: VideoResourceKind.PROP,
  imageId: 'ae61542f-d9ac-4df2-8b75-9ab481e85ce3',
}
const shots: ShotDraft[] = [
  { endSec: 3, visual: '◆人物◆女生\n◆道具◆机械键盘，女生在打字。', caption: '女生' },
  { endSec: 6, visual: '女生转身。', caption: '' },
  { endSec: 9, visual: '空镜。', caption: '' },
]
const bound = syncShotResources(shots, [person, keyboard])

it('按正文匹配并去重，提交和重新加载保留多行文本及对应文件', () => {
  expect(bound.map(s => s.resources)).toEqual([[person, keyboard], [person], undefined])
  expect(toShotDrafts(chainShots(bound, 9), 9)).toEqual(bound)
  const result = buildRenderRequest(
    { title: '测试', script: '脚本', videoPrompt: '慢推', negativePrompt: '' },
    bound,
    9,
  )
  expect(result.ok && result.value.shots).toEqual(chainShots(bound, 9))
  expect(shots[0]).not.toHaveProperty('resources')
})

it('名称改动按最长匹配跨镜修改，不改变字幕和长名称', () => {
  const student = { ...person, name: '女生甲' }
  const withLongName = syncShotResources(updateShot(bound, 1, { visual: '女生甲和女生' }), [
    person,
    student,
    keyboard,
  ])
  const renamed = saveResourceBinding(withLongName, 0, { ...person, name: '女主' }, '女生')
  expect(renamed?.map(s => s.visual)).toEqual([
    '◆人物◆女主\n◆道具◆机械键盘，女主在打字。',
    '女生甲和女主',
    '空镜。',
  ])
  expect(renamed?.[0]?.caption).toBe('女生')
  expect(renamed?.[1]?.resources?.map(r => r.name)).toEqual(['女主', '女生甲'])
})

it('删除最后一处引用后保留关联，重新输入时迁移至对应镜头，解除时保留正文', () => {
  const remaining = removeShot(bound, 0)
  expect(videoResourceCatalog(remaining)).toContainEqual(keyboard)
  const typed = updateShot(remaining, 1, { visual: '机械键盘' })
  expect(typed.map(s => s.resources)).toEqual([[person], [keyboard]])
  expect(syncShotResources(typed, [])).toEqual([
    { ...shots[1] },
    { ...shots[2], visual: '机械键盘' },
  ])
})

it('改绑图片后所有引用同步切换，失效时指出所属镜头', () => {
  const next = saveResourceBinding(bound, 0, { ...person, imageId: keyboard.imageId }, '女生')
  expect(next?.[1]?.resources?.[0]?.imageId).toBe(keyboard.imageId)
  expect(resourceIssue(bound, [])).toContain('镜头 1 的「女生」')
  expect(resourceIssue(shots, [])).toBeUndefined()
})

it('新名称只插入一次，不覆盖已选内容，任何一镜越界时整次编辑不生效', () => {
  expect(saveResourceBinding(shots, 2, person, undefined, 2)?.[2]?.visual).toBe('空镜女生。')
  expect(saveResourceBinding(shots, 1, person, undefined, 2)?.[1]?.visual).toBe('女生转身。')
  const full = updateShot(bound, 2, { visual: '女生' + '。'.repeat(VIDEO_MAX_SHOT_VISUAL - 2) })
  expect(saveResourceBinding(full, 0, { ...person, name: '女主角' }, '女生')).toBeUndefined()
  expect(saveResourceBinding(full, 2, { ...person, name: '其他人' })).toBeUndefined()
  expect(full[0]?.visual).toBe(shots[0]?.visual)
})
