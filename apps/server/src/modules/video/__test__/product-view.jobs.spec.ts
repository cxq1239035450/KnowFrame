/**
 * @file 产品三视图设定图任务纯函数测试
 * @description 验证设定图队列的确定性 jobId 与存储 key、“已确认”的判定（已选用设定图且与确认时一致，旧版按视角的确认无效）、产品说明拼接，以及从存储读取图片时的缺失与格式校验。
 */
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import {
  isProductViewsConfirmed,
  PRODUCT_SHEET_VIEW,
  productDescriptionOf,
  productViewJobId,
  productViewStorageKey,
  readStoredImage,
} from '../views/product-view.jobs'
import { PNG_BYTES } from './video-studio.fakes'

const LEGACY = { front: 'f', side: 's', back: 'b' } as never

describe('product-view.jobs', () => {
  it('jobId 与存储 key 由生成任务 id、版本号与图片 id 确定', () => {
    expect(productViewJobId('gen-1', 3)).toBe('gen-1-views-3')
    expect(productViewStorageKey('gen-1', 'item-1', 'webp')).toBe(
      'video-studio/generations/gen-1/views/item-1.webp',
    )
  })

  it('已选用设定图且与确认时一致才算已确认', () => {
    expect(PRODUCT_SHEET_VIEW).toBe('sheet')
    expect(isProductViewsConfirmed({ sheet: 'a' }, { sheet: 'a' })).toBe(true)
    expect(isProductViewsConfirmed({ sheet: 'a' }, null)).toBe(false)
    expect(isProductViewsConfirmed(null, { sheet: 'a' })).toBe(false)
    expect(isProductViewsConfirmed(undefined, undefined)).toBe(false)
    expect(isProductViewsConfirmed({}, {})).toBe(false)
    expect(isProductViewsConfirmed({ sheet: 'b' }, { sheet: 'a' })).toBe(false)
    expect(isProductViewsConfirmed(LEGACY, LEGACY)).toBe(false)
  })

  it('产品说明只拼接非空的标题、文案与参考图片描述', () => {
    expect(
      productDescriptionOf({ title: '耳机', inputText: '降噪', imageDescription: '黑色' }),
    ).toBe('视频标题：耳机\n用户文案：降噪\n参考图片描述：黑色')
    expect(productDescriptionOf({ title: null, inputText: '降噪', imageDescription: '' })).toBe(
      '用户文案：降噪',
    )
    expect(productDescriptionOf({ title: null, inputText: null, imageDescription: null })).toBe('')
  })

  it('从存储读取图片并识别扩展名，缺失或不是图片时报错', async () => {
    const storage = new MockStorageAdapter()
    await storage.put({ key: 'a.png', body: PNG_BYTES, contentType: 'image/png' })
    await storage.put({
      key: 'b.txt',
      body: Buffer.from('not an image'),
      contentType: 'text/plain',
    })
    expect(await readStoredImage(storage, 'a.png')).toEqual({ bytes: PNG_BYTES, extension: 'png' })
    await expect(readStoredImage(storage, 'missing.png')).rejects.toThrow('图片不存在')
    await expect(readStoredImage(storage, 'b.txt')).rejects.toThrow('格式无法识别')
  })
})
