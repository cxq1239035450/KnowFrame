/**
 * @file 临时目录清理工具测试
 * @description 验证目录被删除、带重试参数调用，以及删除失败（如 Windows 上目录被占用）时返回 false 而不抛错。
 */
import { access, mkdtemp, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { removeTempDir } from '../temp-dir.util'

describe('removeTempDir', () => {
  it('删除目录及其中文件', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'knowframe-temp-dir-'))
    await writeFile(join(dir, 'product.webp'), 'x')
    expect(await removeTempDir(dir)).toBe(true)
    await expect(access(dir)).rejects.toThrow()
  })

  it('带重试参数调用删除', async () => {
    const remove = jest.fn().mockResolvedValue(undefined)
    await removeTempDir('/tmp/x', remove)
    expect(remove).toHaveBeenCalledWith(
      '/tmp/x',
      expect.objectContaining({ recursive: true, force: true, maxRetries: 5 }),
    )
  })

  it('目录被占用时返回 false 而不抛错', async () => {
    const busy = Object.assign(new Error('EBUSY: resource busy or locked, rmdir'), {
      code: 'EBUSY',
    })
    const remove = jest.fn().mockRejectedValue(busy)
    await expect(removeTempDir('/tmp/x', remove)).resolves.toBe(false)
  })
})
