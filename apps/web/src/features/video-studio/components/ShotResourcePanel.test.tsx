/**
 * @file 分镜资源侧栏回归测试
 * @description 校验只展示当前任务可绑定的参考图，参考图名称作为默认资源名，命名和图片上限独立生效，上传、失效和只读状态不会产生误操作。
 */
import {
  type VideoReferenceImage,
  type VideoShotResource,
  VIDEO_MAX_REFERENCE_IMAGES,
} from '@knowframe/shared'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ShotResourcePanel } from './ShotResourcePanel'
import {
  shotResourceChoices,
  uploadedImageId,
  prepareShotResource,
  shotFileName,
  suggestShotName,
  uniqueShotName,
} from './shot-resource-panel'

const upload = { isPending: false, mutate: vi.fn() }
vi.mock('../api/reference-images.api', () => ({ useUploadReferenceImage: () => upload }))

const generationId = '00000000-0000-4000-8000-000000000001'
const image: VideoReferenceImage = {
  id: '00000000-0000-4000-8000-000000000002',
  generationId,
  role: 'reference',
  imageUrl: '/reference-a.jpg',
  createdAt: '2026-02-01T00:00:00Z',
}
const resource: VideoShotResource = {
  kind: 'scene',
  name: '展厅',
  imageId: image.id,
  fileName: '展厅全景.jpg',
}
const resources = Array.from({ length: VIDEO_MAX_REFERENCE_IMAGES }, (_, index) => ({
  ...resource,
  name: `展厅${index + 1}`,
}))
const references = resources.map((_, index) => ({
  ...image,
  id: `00000000-0000-4000-8000-000000000${String(index + 10).padStart(3, '0')}`,
}))
function render(props: Partial<ComponentProps<typeof ShotResourcePanel>> = {}): string {
  return renderToStaticMarkup(
    <ShotResourcePanel
      generationId={generationId}
      references={[image]}
      resources={[]}
      selectionText=""
      disabled={false}
      onSave={vi.fn()}
      onRemove={vi.fn()}
      onInsert={vi.fn()}
      onClose={vi.fn()}
      {...props}
    />,
  )
}
function disabled(html: string, label: string): boolean {
  const button = html
    .match(/<button\b[^>]*>[\s\S]*?<\/button>/g)
    ?.find(markup => markup.includes(label))
  if (!button) throw new Error(`找不到按钮 ${label}`)
  return /^<button\b[^>]*\bdisabled/.test(button)
}

describe('分镜资源侧栏', () => {
  it('保留选中的词，排除首帧、其他任务和无效图片，选择前禁止保存', () => {
    const html = render({
      selectionText: '  车间  ',
      references: [
        image,
        {
          ...image,
          id: references[0]!.id,
          generationId: references[1]!.id,
          imageUrl: '/private.jpg',
        },
        { ...image, id: references[2]!.id, role: 'first_frame', imageUrl: '/first.jpg' },
        { ...image, id: 'bad', imageUrl: '/broken.jpg' },
      ],
    })
    expect(html).toContain('value="车间"')
    expect(html).toContain('/reference-a.jpg')
    expect(html).not.toMatch(/private.jpg|first.jpg|broken.jpg|<form/)
    expect(disabled(html, '保存关联')).toBe(true)
    expect(upload.mutate).not.toHaveBeenCalled()
  })
  it('提示名称重复、超长或含换行，名称唯一时可复用同图', () => {
    expect(render({ resources: [resource], selectionText: ' 展厅 ' })).toContain('已使用这个名称')
    for (const selectionText of ['门口\n大厅', '字'.repeat(41)]) {
      expect(render({ selectionText })).toContain('请输入 1 至 40 个字符')
    }
    const html = render({
      resources: [resource, { ...resource, name: '入口' }],
      selectedName: '入口',
    })
    expect(html).toContain('展厅全景.jpg')
    expect(html).toContain('本任务所有同名引用')
    expect(html).not.toContain('已使用这个名称')
    expect(disabled(html, '插入名称')).toBe(false)
    expect(disabled(html, '解除关联')).toBe(false)
  })
  it('只限制新建超出上限的名称，仍可修改已有资源', () => {
    expect(render({ resources })).toContain('请先解除一项关联')
    expect(disabled(render({ resources, selectedName: '展厅1' }), '解除关联')).toBe(false)
  })
  it('参考图满额禁止继续上传，仍可选择已有图', () => {
    const html = render({ references })
    expect(disabled(html, '上传图片')).toBe(true)
    expect(disabled(html, '参考图 1')).toBe(false)
    expect(html).toContain('可用同一张图关联多个名称')
  })
  it('原图失效后仍提示原文件名，允许解除或换图，不允许插入', () => {
    const html = render({ resources: [resource], selectedName: resource.name, references: [] })
    expect(html).toContain('展厅全景.jpg')
    expect(html).toContain('已不可用')
    expect(disabled(html, '插入名称')).toBe(true)
    expect(disabled(html, '解除关联')).toBe(false)
    expect(disabled(html, '上传图片')).toBe(false)
  })
  it('参考图已命名时显示名称并作为默认资源名，可预先选中指定图片', () => {
    const html = render({
      references: [{ ...image, name: '阀门正面' }],
      initialImageId: image.id,
    })
    expect(html).toContain('value="阀门正面"')
    expect(html).toContain('aria-pressed="true"')
    expect(disabled(html, '保存关联')).toBe(false)
    expect(
      render({
        references: [{ ...image, name: '阀门正面' }],
        initialImageId: image.id,
        selectionText: '球阀',
      }),
    ).toContain('value="球阀"')
  })
  it('图片名与已有资源重名时默认名自动加序号，选中的词原样保留', () => {
    const named = { ...image, name: '阀门正面' }
    const taken = [{ ...resource, name: '阀门正面' }]
    expect(render({ references: [named], resources: taken, initialImageId: image.id })).toContain(
      'value="阀门正面 2"',
    )
    const html = render({
      references: [named],
      resources: taken,
      initialImageId: image.id,
      selectionText: '阀门正面',
    })
    expect(html).toContain('value="阀门正面"')
    expect(html).toContain('已使用这个名称')
  })
  it('只读时可以关闭，上传中锁定所有操作', () => {
    const props = { resources: [resource], selectedName: resource.name }
    const locked = render({ ...props, disabled: true })
    expect(disabled(locked, '关闭资源面板')).toBe(false)
    expect(disabled(locked, '解除关联')).toBe(true)
    upload.isPending = true
    try {
      const html = render(props)
      expect(html).toContain('上传中')
      for (const label of ['关闭资源面板', '解除关联', '插入名称', '保存修改', '上传中']) {
        expect(disabled(html, label)).toBe(true)
      }
    } finally {
      upload.isPending = false
    }
  })
})
describe('分镜资源文件与绑定', () => {
  it('优先使用选词，其次取文件名，保留名称中的句点', () => {
    expect(suggestShotName('  入口  ', '车间.外景.JPG')).toBe('入口')
    expect(suggestShotName('', '车间.外景.JPG')).toBe('车间.外景')
    expect(suggestShotName('')).toBe('')
    expect(shotFileName('C:\\fakepath\\现场/产品\n正面.webp')).toBe('产品 正面.webp')
    const long = shotFileName('新'.repeat(39) + '🟢' + '货'.repeat(140) + '.jpeg')
    expect(long).toHaveLength(160)
    expect(long).toMatch(/\.jpeg$/)
    expect(suggestShotName('', long)).toBe('新'.repeat(39))
    expect(suggestShotName('', 'IMG_20240501_123456.jpg')).toBe('')
    expect(suggestShotName('', '微信图片_20240501.png')).toBe('')
  })
  it('默认名撞名时依次加序号，超长名称截断后仍不超过 40 字', () => {
    const named = (...names: string[]): VideoShotResource[] =>
      names.map(name => ({ ...resource, name }))
    expect(uniqueShotName('阀门', [])).toBe('阀门')
    expect(uniqueShotName('  ', named('阀门'))).toBe('')
    expect(uniqueShotName(' 阀门 ', named('阀门'))).toBe('阀门 2')
    expect(uniqueShotName('阀门', named('阀门', '阀门 2', '阀门 3'))).toBe('阀门 4')
    const long = '字'.repeat(40)
    const next = uniqueShotName(long, named(long))
    expect(next).toBe('字'.repeat(38) + ' 2')
    expect(next.length).toBeLessThanOrEqual(40)
  })
  it('按 ID 差集识别新增图片，拒绝其他任务、首帧、无变化和并发歧义', () => {
    const previous = references[0]!
    const result = { generationId, firstFrame: null, references: [image, previous] }
    expect(uploadedImageId(generationId, [previous], result)).toBe(image.id)
    expect(uploadedImageId(generationId, [], result)).toBeUndefined()
    expect(uploadedImageId(generationId, [previous, image], result)).toBeUndefined()
    expect(
      uploadedImageId(generationId, [previous], { ...result, generationId: previous.id }),
    ).toBeUndefined()
    for (const invalid of [
      { ...image, generationId: previous.id },
      { ...image, role: 'first_frame' as const },
    ]) {
      expect(
        uploadedImageId(generationId, [previous], { ...result, references: [invalid, previous] }),
      ).toBeUndefined()
    }
  })
  it('同图可绑定不同名称，更换文件不沿用旧文件名，不持久化签名或编号标签', () => {
    const other = { ...references[0]!, imageUrl: '/images/preview?signature=hidden' }
    const [first, second] = shotResourceChoices(generationId, [image, other], [resource], {
      [other.id]: '包装.png',
    })
    expect(prepareShotResource('prop', '  柜子 ', first, [resource]).resource).toEqual({
      ...resource,
      name: '柜子',
      kind: 'prop',
    })
    expect(prepareShotResource('prop', resource.name, first, [resource]).resource).toBeUndefined()
    expect(
      prepareShotResource('prop', resource.name, second, [resource], resource.name).resource,
    ).toEqual({ name: resource.name, kind: 'prop', imageId: other.id, fileName: '包装.png' })
    const [unknown] = shotResourceChoices(generationId, [other], [], {})
    expect(unknown?.label).toBe('参考图 1')
    const saved = prepareShotResource('person', '店长', unknown, []).resource
    expect(saved?.fileName).toBeUndefined()
    expect(JSON.stringify(saved)).not.toMatch(/signature|http|参考图/)
    expect(prepareShotResource('prop', '产品', undefined, []).resource).toBeUndefined()
    expect(prepareShotResource('prop', '  ', first, []).resource).toBeUndefined()
  })
})
