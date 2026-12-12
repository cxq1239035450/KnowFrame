/**
 * @file 哈希工具测试
 * @description 验证按流计算的文件 sha256 与按 Buffer 计算的结果一致（上传去重依赖两者相同），包括空文件。
 */
import { mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { sha256, sha256File } from '../hash.util'

describe('sha256File', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'knowframe-hash-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it.each([Buffer.alloc(0), Buffer.from('hello'), Buffer.alloc(200_000, 7)])(
    '与 sha256(Buffer) 一致（%#）',
    async content => {
      const path = join(dir, 'f')
      await writeFile(path, content)
      expect(await sha256File(path)).toBe(sha256(content))
    },
  )
})
