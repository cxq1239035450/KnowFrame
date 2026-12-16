/**
 * @file 角色图片特征提取服务测试
 * @description 验证从上传图片、素材库已有图片或二者组合提取角色外观与服装草稿，以及空图片、超数量上限、非图片格式、超长文本截断与 Agent 输出格式异常的处理。
 */
import { Logger } from '@nestjs/common'
import type { ConfigService } from '@nestjs/config'
import { CHARACTER_MAX_TRAIT, ErrorCode } from '@knowframe/shared'
import { runInWorkspace } from '@common/workspace/workspace-context'
import type { Env } from '@configs/env.config'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockMediaProbeAdapter } from '@integrations/media-probe/adapters/mock.adapter'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { encodeSolidPng } from '@utils/image.util'
import { InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import { AssetLibraryService } from '../asset-library.service'
import { CharacterTraitExtractService } from '../characters/character-trait-extract.service'
import type { AssetEntity } from '../entities/asset.entity'
import type { CharacterImageEntity } from '../entities/character-image.entity'
import type { CharacterEntity } from '../entities/character.entity'

const WORKSPACE = '12745def-2687-4ee1-aa45-7364e4fbed53'
const PNG_A = encodeSolidPng(12, 8, [10, 20, 30])
const PNG_B = encodeSolidPng(16, 16, [80, 90, 100])
const PNG_C = encodeSolidPng(20, 10, [5, 6, 7])
const PNG_D = encodeSolidPng(10, 10, [1, 2, 3])

const inWs = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(WORKSPACE, fn)
const file = (buffer: Buffer): { buffer: Buffer; size: number } => ({ buffer, size: buffer.length })

const fakeConfig = {
  get: () => 30_000,
} as unknown as ConfigService<Env, true>

describe('CharacterTraitExtractService', () => {
  let storage: MockStorageAdapter
  let assets: AssetLibraryService
  let agent: MockAgentAdapter
  let service: CharacterTraitExtractService

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    storage = new MockStorageAdapter()
    assets = new AssetLibraryService(
      new InMemoryRepository<AssetEntity>() as never,
      storage,
      new MockMediaProbeAdapter(),
      new InMemoryRepository<CharacterEntity>() as never,
      new InMemoryRepository<CharacterImageEntity>() as never,
    )
    agent = new MockAgentAdapter()
    service = new CharacterTraitExtractService(assets, agent, storage, fakeConfig)
  })

  afterEach(() => jest.restoreAllMocks())

  it('支持上传文件与素材库图片混合识别，确定性返回外观与服装', async () => {
    const { asset } = await inWs(() => assets.upload(file(PNG_B), { name: '侧面照' }))
    const spy = jest.spyOn(agent, 'analyzeVideo')

    const result = await inWs(() => service.extract([file(PNG_A)], { assetIds: [asset.id] }))
    expect(result.appearance).toContain('共 2 张参考图')
    expect(result.wardrobe).toContain('模拟提取服装')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0]?.[0].frames).toHaveLength(2)
  })

  it('空输入、超过 3 张上限或非法图片格式返回校验失败', async () => {
    await expect(inWs(() => service.extract([], {}))).rejects.toMatchObject({
      errorCode: ErrorCode.VALIDATION_FAILED,
    })
    await expect(
      inWs(() =>
        service.extract([file(PNG_A), file(PNG_B), file(PNG_C), file(PNG_D)], {}),
      ),
    ).rejects.toMatchObject({ errorCode: ErrorCode.VALIDATION_FAILED })
    await expect(
      inWs(() => service.extract([file(Buffer.from('not-an-image'))], {})),
    ).rejects.toMatchObject({ errorCode: ErrorCode.VALIDATION_FAILED })
  })

  it('超长描述自动截断到设定字数上限，Agent 格式不合法抛外部集成错误', async () => {
    jest.spyOn(agent, 'analyzeVideo').mockResolvedValueOnce({
      output: {
        appearance: `  ${'甲'.repeat(CHARACTER_MAX_TRAIT + 40)}  `,
        wardrobe: '  深灰色西装外套  ',
      },
      engine: 'mock',
      durationMs: 5,
    })
    const clipped = await inWs(() => service.extract([file(PNG_A)], {}))
    expect(clipped.appearance).toHaveLength(CHARACTER_MAX_TRAIT)
    expect(clipped.wardrobe).toBe('深灰色西装外套')

    jest.spyOn(agent, 'analyzeVideo').mockResolvedValueOnce({
      output: { unexpected: true },
      engine: 'mock',
      durationMs: 1,
    })
    await expect(inWs(() => service.extract([file(PNG_A)], {}))).rejects.toThrow(
      '角色图片特征提取结果格式不正确',
    )
  })
})
