/**
 * @file 素材拓展提示词测试
 * @description 验证素材需求分析提示词标出需实拍与含待补充事实的镜头并写明 AI 图不能代替实拍、不能补充事实，结果校验丢弃不合格条目（含实拍或待补充标记）并按上限截断，外层结构不对时返回 undefined，以及生图提示词按引擎给出输出要求与参考图，继续优化时要求在当前版本上按修改说明调整、其余保持不变。
 */
import {
  buildMaterialImagePrompt,
  buildMaterialNeedsPrompt,
  MATERIAL_BASE_IMAGE_LABEL,
  materialNeedsJsonSchema,
  parseMaterialNeeds,
} from '../agent/adapters/material-prompts'

const input = {
  idempotencyKey: 'k',
  productDescription: '视频标题：耳机',
  presetMaterials: '产品图、用途、特点',
  shots: [
    {
      index: 0,
      visual: '【需实拍素材】车间',
      caption: '工厂',
      resourceNames: [],
      liveFootage: true,
      missingFacts: false,
    },
    {
      index: 1,
      visual: '城市夜景',
      caption: '',
      resourceNames: ['耳机'],
      liveFootage: false,
      missingFacts: true,
    },
  ],
  existingReferenceNames: ['耳机'],
  maxItems: 3,
  note: '偏暖色',
  timeoutMs: 1_000,
}

const item = { shotIndexes: [1], purpose: '夜景氛围', prompt: '城市夜景，暖色灯光', name: '夜景' }

describe('buildMaterialNeedsPrompt', () => {
  it('标出需实拍与待补充事实的镜头，写明规则、预设素材与用户说明', () => {
    const prompt = buildMaterialNeedsPrompt(input)
    expect(prompt).toContain('#0【需实拍，不可作为目标镜头】')
    expect(prompt).toContain('#1【含待补充的事实，不要为缺失的事实配图】')
    expect(prompt).toContain('不能代替实拍')
    expect(prompt).toContain('不要用 AI 图补充事实')
    expect(prompt).toContain('产品图、用途、特点')
    expect(prompt).toContain('偏暖色')
    expect(prompt).toContain('已绑定资源：耳机')
    expect(prompt).toContain('最多 3 张')
  })

  it('JSON Schema 限制条数', () => {
    expect(materialNeedsJsonSchema(2)).toMatchObject({ properties: { items: { maxItems: 2 } } })
  })
})

describe('parseMaterialNeeds', () => {
  it('丢弃不合格与带标记的条目，按上限截断', () => {
    const parsed = parseMaterialNeeds(
      {
        items: [
          item,
          { ...item, name: '实拍', prompt: '【需实拍素材】车间' },
          { ...item, name: '证书', prompt: '展示[待补充：证书]' },
          { ...item, shotIndexes: [] },
          { ...item, name: '夜景2' },
          { ...item, name: '夜景3' },
        ],
      },
      2,
    )
    expect(parsed?.items.map(entry => entry.name)).toEqual(['夜景', '夜景2'])
    expect(parsed?.dropped).toHaveLength(3)
  })

  it('外层结构不对时返回 undefined', () => {
    expect(parseMaterialNeeds({ list: [] }, 3)).toBeUndefined()
  })
})

describe('buildMaterialImagePrompt', () => {
  const imageInput = {
    idempotencyKey: 'k',
    prompt: '城市夜景',
    aspectRatio: '9:16',
    references: [],
    timeoutMs: 1,
  }

  it('agy 只用生图工具并返回原始路径，列出参考图', () => {
    const prompt = buildMaterialImagePrompt(
      imageInput,
      [{ label: '产品三视图设定图', path: 'C:/tmp/sheet.png' }],
      'agy',
      'C:/tmp/out.png',
    )
    expect(prompt).toContain('竖屏 9:16')
    expect(prompt).toContain('产品三视图设定图：C:/tmp/sheet.png')
    expect(prompt).toContain('不要画出文字、Logo、证书')
    expect(prompt).toContain('原始图片路径')
  })

  it('codex 可以另存到指定路径', () => {
    const prompt = buildMaterialImagePrompt(imageInput, [], 'codex', 'C:/tmp/out.png')
    expect(prompt).toContain('C:/tmp/out.png')
    expect(prompt).not.toContain('参考图片（本机文件')
    expect(prompt).not.toContain('修改要求')
  })

  it('继续优化：以当前版本为基础，写明修改要求并保持其余不变，仍禁止文字与 Logo', () => {
    const prompt = buildMaterialImagePrompt(
      {
        ...imageInput,
        refine: {
          baseImage: { bytes: Buffer.alloc(1), extension: 'png' },
          instruction: '背景更暗',
        },
      },
      [{ label: MATERIAL_BASE_IMAGE_LABEL, path: 'C:/tmp/base-image.png' }],
      'agy',
      'C:/tmp/out.png',
    )
    expect(prompt).toContain('## 原画面描述\n城市夜景')
    expect(prompt).toContain('## 修改要求（在“当前版本”参考图上修改）\n背景更暗')
    expect(prompt).toContain('保持与当前版本一致')
    expect(prompt).toContain(`${MATERIAL_BASE_IMAGE_LABEL}：C:/tmp/base-image.png`)
    expect(prompt).toContain('不要画出文字、Logo、证书')
    expect(prompt).toContain('不要返回参考图（包括“当前版本”）的路径')
  })
})
