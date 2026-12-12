/**
 * @file 存储迁移测试
 * @description 验证预览无写入、校验迁移、重复执行跳过、目标冲突和失败后恢复，不调用 OSS。
 */
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { migrateLocalStorage } from '../storage/migrate-local'
import { MockStorageAdapter } from '../storage/adapters/mock.adapter'
import { IntegrationError } from '../integration.error'

describe('本地存储迁移', () => {
  let root: string
  let target: MockStorageAdapter
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'knowframe-oss-migration-'))
    await mkdir(join(root, 'video-studio'))
    await writeFile(join(root, 'video-studio', 'a.mp4'), 'a')
    await writeFile(join(root, 'video-studio', 'b.mp4'), 'bb')
    target = new MockStorageAdapter()
  })
  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })
  it('预览仅统计，迁移保持 key 和本地文件，重跑跳过同内容', async () => {
    expect(await migrateLocalStorage(root)).toEqual({
      files: 2,
      bytes: 3,
      uploaded: 0,
      skipped: 0,
      dryRun: true,
    })
    expect(await migrateLocalStorage(root, target)).toMatchObject({
      uploaded: 2,
      skipped: 0,
      dryRun: false,
    })
    expect(await target.get('video-studio/a.mp4')).toEqual(Buffer.from('a'))
    expect(await readFile(join(root, 'video-studio', 'a.mp4'))).toEqual(Buffer.from('a'))
    expect(await migrateLocalStorage(root, target)).toMatchObject({ uploaded: 0, skipped: 2 })
  })
  it('不同内容的同 key 不覆盖', async () => {
    await target.put({
      key: 'video-studio/a.mp4',
      body: Buffer.from('other'),
      contentType: 'video/mp4',
    })
    await expect(migrateLocalStorage(root, target)).rejects.toThrow('迁移冲突')
    expect(await target.get('video-studio/a.mp4')).toEqual(Buffer.from('other'))
  })
  it('部分写入后失败，重跑不重复已完成文件', async () => {
    const put = target.put.bind(target)
    jest
      .spyOn(target, 'put')
      .mockImplementationOnce(put)
      .mockRejectedValueOnce(new IntegrationError('storage', 'timeout', true))
      .mockImplementation(put)
    await expect(migrateLocalStorage(root, target)).rejects.toThrow('timeout')
    expect(await migrateLocalStorage(root, target)).toMatchObject({ uploaded: 1, skipped: 1 })
  })
  it('远端回读与本地不同则验收失败', async () => {
    jest.spyOn(target, 'get').mockResolvedValueOnce(null).mockResolvedValueOnce(Buffer.from('bad'))
    await expect(migrateLocalStorage(root, target)).rejects.toThrow('校验失败')
  })
})
