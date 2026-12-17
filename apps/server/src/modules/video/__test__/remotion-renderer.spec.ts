/**
 * @file Remotion 渲染器测试
 * @description 用假 Agent 与假进程验证 brief 与提示词构造（含镜头图片文件与整段片段）、项目预检、正常渲染、首次渲染失败后的修复、修复后仍失败、ffprobe 校验与串行执行；不依赖真实的 Remotion 项目。
 */
import { existsSync } from 'fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { VideoAspectRatio, WHOLE_VIDEO_SHOT_INDEX } from '@knowframe/shared'
import type { AgentPort, AuthorVideoCompositionInput } from '@integrations/agent/agent.port'
import { buildAuthoringPrompt, buildRemotionBrief, shotImageFiles } from '../media/remotion-brief'
import { buildClipComposition } from '../media/remotion-clips'
import {
  RemotionVideoRenderer,
  type RemotionVideoRendererOptions,
} from '../media/remotion.renderer'
import type { RenderClipInput, RenderPlatformBrief } from '../media/video-renderer'
import { createFakeSpawn, type FakeSpawnCall, type FakeSpawnOutcome } from './media-fake-spawn'

const platform: RenderPlatformBrief = {
  label: '抖音信息流',
  officialSpec: '9:16 竖屏',
  safeZone: '底部 20% 与右侧 15% 为互动按钮区域',
  captions: '大字号居中',
  pacing: '每 2 秒切换',
  hook: '前 3 秒给出结论',
  cta: '结尾引导关注',
}

const baseInput: RenderClipInput = {
  jobKey: 'gen-1-render-1',
  title: '冷萃新品首发',
  durationSec: 10,
  aspectRatio: VideoAspectRatio.PORTRAIT,
  shots: [
    { startSec: 0, endSec: 4, visual: '冰块落入玻璃杯', caption: '3秒降温的秘密' },
    { startSec: 4, endSec: 10, visual: '咖啡倾倒特写', caption: '一口清爽到底' },
  ],
  videoPrompt: 'Bright editorial studio lighting',
  negativePrompt: 'blurry, watermark',
  platform,
  language: { id: 'zh-CN', label: '简体中文' },
}

const VIDEO_SOURCE = 'export const Video = () => null;\n'

function createFakeAgent(
  onAuthor: (input: AuthorVideoCompositionInput) => Promise<void>,
): AgentPort & { calls: AuthorVideoCompositionInput[] } {
  const calls: AuthorVideoCompositionInput[] = []
  return {
    engine: { id: 'fake', label: 'fake' },
    calls,
    engineOf: () => ({ id: 'fake', label: 'fake' }),
    draftVideoScript: () => Promise.reject(new Error('not used')),
    collectIntel: () => Promise.reject(new Error('not used')),
    analyzeVideo: () => Promise.reject(new Error('not used')),
    assessKnowledgeCandidate: () => Promise.reject(new Error('not used')),
    collectSocialVideos: () => Promise.reject(new Error('not used')),
    inferAudiencePersona: () => Promise.reject(new Error('not used')),
    summarizeSocialTrends: () => Promise.reject(new Error('not used')),
    answerAssistant: () => Promise.reject(new Error('not used')),
    profileEnterprise: () => Promise.reject(new Error('not used')),
    summarizeReviewLessons: () => Promise.reject(new Error('not used')),
    generateProductViews: () => Promise.reject(new Error('not used')),
    generateCharacterSheet: () => Promise.reject(new Error('not used')),
    proposeMaterialNeeds: () => Promise.reject(new Error('not used')),
    generateMaterialImage: () => Promise.reject(new Error('not used')),
    authorVideoComposition: async input => {
      calls.push(input)
      await onAuthor(input)
    },
  }
}

const writeVideo = async (input: AuthorVideoCompositionInput): Promise<void> => {
  await writeFile(input.targetFile, VIDEO_SOURCE, 'utf8')
}

type RenderHandler = (call: FakeSpawnCall, renderAttempt: number) => Promise<FakeSpawnOutcome>

const writeOutput: RenderHandler = async call => {
  await writeFile(call.args[4] ?? '', Buffer.from('fake-mp4'))
  return { exitCode: 0 }
}

function createRemotionSpawn(
  onRender: RenderHandler = writeOutput,
  probe: unknown = { streams: [{ width: 720, height: 1280 }], format: { duration: '10.000' } },
): ReturnType<typeof createFakeSpawn> & { renders: () => number } {
  let renders = 0
  const fake = createFakeSpawn(async call => {
    if (call.args[1] === 'render') {
      renders += 1
      return onRender(call, renders)
    }
    if (call.command === 'ffprobe-test') return { exitCode: 0, stdout: JSON.stringify(probe) }
    return { exitCode: 127, stderr: `unexpected command ${call.command}` }
  })
  return Object.assign(fake, { renders: () => renders })
}

describe('buildRemotionBrief', () => {
  it('包含尺寸、帧数、平台、语言与参考图文件名', () => {
    const brief = buildRemotionBrief({
      ...baseInput,
      durationSec: 12,
      image: { bytes: Buffer.from([1]), extension: 'webp' },
    })
    expect(brief).toMatchObject({
      fps: 30,
      durationInFrames: 360,
      width: 720,
      height: 1280,
      image: 'input.webp',
      platform,
      language: { id: 'zh-CN', label: '简体中文' },
      negativePrompt: 'blurry, watermark',
    })
  })

  it('没有平台、语言和图片时为 null', () => {
    const brief = buildRemotionBrief({
      ...baseInput,
      durationSec: 5,
      aspectRatio: VideoAspectRatio.LANDSCAPE,
      platform: undefined,
      language: undefined,
      negativePrompt: undefined,
    })
    expect(brief).toMatchObject({
      width: 1280,
      height: 720,
      durationInFrames: 150,
      image: null,
      platform: null,
      language: null,
      negativePrompt: '',
    })
  })

  it('拒绝无效时长', () => {
    expect(() => buildRemotionBrief({ ...baseInput, durationSec: 0 })).toThrow('无效的视频时长')
  })

  it('有镜头图片时每段 shot 按序号轮换带上 public 中的图片文件名', () => {
    const shotImages = [
      { bytes: Buffer.from([1]), extension: 'png' as const },
      { bytes: Buffer.from([2]), extension: 'webp' as const },
    ]
    expect(shotImageFiles({ shotImages })).toEqual(['shot-image-0.png', 'shot-image-1.webp'])
    const brief = buildRemotionBrief({ ...baseInput, shotImages })
    expect(brief.shots.map(shot => shot.image)).toEqual(['shot-image-0.png', 'shot-image-1.webp'])
    expect(buildAuthoringPrompt({ jobDirRel: 'jobs/demo', brief })).toContain(
      'staticFile(shot.image)',
    )
  })

  it('没有镜头图片时 shot.image 为 null，提示词不要求 staticFile(shot.image)', () => {
    expect(shotImageFiles({})).toEqual([])
    const brief = buildRemotionBrief(baseInput)
    expect(brief.shots.every(shot => shot.image === null)).toBe(true)
    expect(buildAuthoringPrompt({ jobDirRel: 'jobs/demo', brief })).not.toContain(
      'staticFile(shot.image)',
    )
  })

  it('整段片段（WHOLE_VIDEO_SHOT_INDEX）在 brief 中记为 clip-whole.mp4', () => {
    const brief = buildRemotionBrief({
      ...baseInput,
      clips: [{ shotIndex: WHOLE_VIDEO_SHOT_INDEX, video: Buffer.from('clip') }],
    })
    expect(brief.clips).toEqual([{ shotIndex: WHOLE_VIDEO_SHOT_INDEX, filename: 'clip-whole.mp4' }])
    expect(buildClipComposition(brief)).toContain('staticFile(clips[0].filename)')
  })
})

describe('buildAuthoringPrompt', () => {
  const brief = buildRemotionBrief(baseInput)

  it('约束 Agent 只修改任务目录并遵循技能与动画规则', () => {
    const prompt = buildAuthoringPrompt({ jobDirRel: 'jobs\\demo-1\\', brief })
    for (const expected of [
      'remotion-best-practices',
      'remotion-markup',
      'remotion-captions',
      'jobs/demo-1/Video.tsx',
      '严禁修改 `jobs/demo-1/index.ts`',
      platform.safeZone,
      'useCurrentFrame',
      'Math.random',
      'DONE',
      '"durationInFrames": 300',
    ]) {
      expect(prompt).toContain(expected)
    }
    expect(prompt).not.toContain('上一次渲染失败')
  })

  it('有修复错误时追加修复说明，只保留报错末尾', () => {
    const repairError = `HEAD-${'e'.repeat(4500)}-TAIL_SENTINEL`
    const prompt = buildAuthoringPrompt({ jobDirRel: 'jobs/demo-1', brief, repairError })
    expect(prompt).toContain('【上一次渲染失败，需要修复】')
    expect(prompt).toContain('TAIL_SENTINEL')
    expect(prompt).not.toContain('HEAD-')
  })
})

describe('RemotionVideoRenderer', () => {
  let tempRoot: string
  let seq = 0

  beforeAll(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), 'knowframe-remotion-test-'))
  })

  afterAll(async () => {
    await rm(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })

  async function createFakeProject(withSkill = true): Promise<string> {
    seq += 1
    const dir = join(tempRoot, `proj-${seq}`)
    await mkdir(join(dir, 'node_modules', '@remotion', 'cli'), { recursive: true })
    await writeFile(join(dir, 'package.json'), '{"name":"remotion-video"}\n')
    await writeFile(join(dir, 'node_modules', '@remotion', 'cli', 'remotion-cli.js'), '// fake\n')
    if (withSkill) {
      const skillDir = join(dir, '.agents', 'skills', 'remotion-best-practices')
      await mkdir(skillDir, { recursive: true })
      await writeFile(join(skillDir, 'SKILL.md'), '# skill\n')
    }
    return dir
  }

  const options = (projectDir: string): RemotionVideoRendererOptions => ({
    projectDir,
    licenseKey: 'test-license',
    ffprobePath: 'ffprobe-test',
    authorTimeoutMs: 1000,
    renderTimeoutMs: 1000,
  })

  it('生成片段走固定模板且不调用 Agent，片段落入 public 目录', async () => {
    const projectDir = await createFakeProject()
    const agent = createFakeAgent(writeVideo)
    const fake = createRemotionSpawn()
    const renderer = new RemotionVideoRenderer(options(projectDir), agent, {
      spawnProcess: fake.spawnProcess,
    })
    const clips = baseInput.shots.map((_, shotIndex) => ({
      shotIndex,
      video: Buffer.from(`clip-${shotIndex}`),
    }))
    await renderer.render({ ...baseInput, clips })
    expect(agent.calls).toHaveLength(0)
    const dir = join(projectDir, 'jobs', baseInput.jobKey)
    expect(await readFile(join(dir, 'public', 'clip-0.mp4'), 'utf8')).toBe('clip-0')
    expect(await readFile(join(dir, 'Video.tsx'), 'utf8')).toContain('OffthreadVideo')
  })

  it('项目缺少技能时给出可操作的提示，且不调用 Agent 和进程', async () => {
    const projectDir = await createFakeProject(false)
    const agent = createFakeAgent(writeVideo)
    const fake = createRemotionSpawn()
    const renderer = new RemotionVideoRenderer(options(projectDir), agent, {
      spawnProcess: fake.spawnProcess,
    })
    await expect(renderer.render(baseInput)).rejects.toThrow(
      /tools\/remotion-video; npx remotion skills add/,
    )
    expect(agent.calls).toHaveLength(0)
    expect(fake.calls).toHaveLength(0)
  })

  it('项目不存在时提示安装依赖', async () => {
    const renderer = new RemotionVideoRenderer(
      options(join(tempRoot, 'missing')),
      createFakeAgent(writeVideo),
    )
    await expect(renderer.render(baseInput)).rejects.toThrow(/tools\/remotion-video; npm i/)
  })

  it('有镜头图片时把图片写入 public 目录并在 brief 中按镜头轮换引用', async () => {
    const projectDir = await createFakeProject()
    const jobDir = join(projectDir, 'jobs', 'gen-1-render-1')
    const renderer = new RemotionVideoRenderer(options(projectDir), createFakeAgent(writeVideo), {
      spawnProcess: createRemotionSpawn().spawnProcess,
    })
    const first = Buffer.from([1, 1])
    const second = Buffer.from([2, 2])

    await renderer.render({
      ...baseInput,
      shotImages: [
        { bytes: first, extension: 'png' },
        { bytes: second, extension: 'jpg' },
      ],
    })

    expect(await readFile(join(jobDir, 'public', 'shot-image-0.png'))).toEqual(first)
    expect(await readFile(join(jobDir, 'public', 'shot-image-1.jpg'))).toEqual(second)
    const brief = JSON.parse(await readFile(join(jobDir, 'brief.json'), 'utf8')) as {
      shots: { image: string | null }[]
    }
    expect(brief.shots.map(shot => shot.image)).toEqual(['shot-image-0.png', 'shot-image-1.jpg'])
  })

  it('正常流程：写入 brief 与图片，Agent 编写代码，渲染并校验后返回字节', async () => {
    const projectDir = await createFakeProject()
    const jobDir = join(projectDir, 'jobs', 'gen-1-render-1')
    const agent = createFakeAgent(async input => {
      await writeVideo(input)
      // Agent 越界改动服务端维护的文件，渲染前应被还原
      await writeFile(join(jobDir, 'brief.json'), '{"tampered":true}\n')
      await writeFile(join(jobDir, 'Root.tsx'), '// tampered\n')
    })
    const fake = createRemotionSpawn()
    const renderer = new RemotionVideoRenderer(options(projectDir), agent, {
      spawnProcess: fake.spawnProcess,
    })
    const imageBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47])

    const result = await renderer.render({
      ...baseInput,
      image: { bytes: imageBytes, extension: 'png' },
    })

    expect(result).toMatchObject({
      contentType: 'video/mp4',
      width: 720,
      height: 1280,
      engine: 'remotion',
    })
    expect(result.video.toString()).toBe('fake-mp4')
    expect(agent.calls).toHaveLength(1)
    expect(agent.calls[0]).toMatchObject({
      idempotencyKey: 'gen-1-render-1-author-1',
      workspaceDir: projectDir,
      targetFile: join(jobDir, 'Video.tsx'),
      timeoutMs: 1000,
    })
    expect(agent.calls[0]?.prompt).not.toContain('上一次渲染失败')

    const brief = JSON.parse(await readFile(join(jobDir, 'brief.json'), 'utf8')) as Record<
      string,
      unknown
    >
    expect(brief).toMatchObject({
      title: '冷萃新品首发',
      durationInFrames: 300,
      image: 'input.png',
    })
    expect(await readFile(join(jobDir, 'Root.tsx'), 'utf8')).toContain('id="SocialVideo"')
    expect(await readFile(join(jobDir, 'index.ts'), 'utf8')).toContain('registerRoot(Root)')
    expect(await readFile(join(jobDir, 'public', 'input.png'))).toEqual(imageBytes)

    const renderCall = fake.calls[0]
    expect(renderCall?.command).toBe(process.execPath)
    expect(renderCall?.options).toMatchObject({ cwd: projectDir, shell: false, windowsHide: true })
    expect(renderCall?.args).toEqual([
      join(projectDir, 'node_modules', '@remotion', 'cli', 'remotion-cli.js'),
      'render',
      'jobs/gen-1-render-1/index.ts',
      'SocialVideo',
      join(jobDir, 'out.mp4'),
      '--public-dir=jobs/gen-1-render-1/public',
      '--license-key=test-license',
      '--log=error',
    ])
    expect(fake.calls[1]?.command).toBe('ffprobe-test')
    expect(fake.calls[1]?.args.at(-1)).toBe(join(jobDir, 'out.mp4'))
    expect(existsSync(join(jobDir, 'out.mp4'))).toBe(false)
    expect(existsSync(join(jobDir, 'Video.tsx'))).toBe(true)
  })

  it('Agent 没有写出 Video.tsx 或缺少 Video 导出时失败', async () => {
    const projectDir = await createFakeProject()
    const fake = createRemotionSpawn()
    const noFile = new RemotionVideoRenderer(
      options(projectDir),
      createFakeAgent(() => Promise.resolve()),
      { spawnProcess: fake.spawnProcess },
    )
    await expect(noFile.render(baseInput)).rejects.toThrow(
      'Agent 未生成 jobs/gen-1-render-1/Video.tsx',
    )

    const noExport = new RemotionVideoRenderer(
      options(projectDir),
      createFakeAgent(async input => writeFile(input.targetFile, 'const Other = () => null\n')),
      { spawnProcess: fake.spawnProcess },
    )
    await expect(noExport.render(baseInput)).rejects.toThrow('缺少有效的 Video 导出')
    expect(fake.calls).toHaveLength(0)
  })

  it('首次渲染失败时带报错让 Agent 修复一次，修复后渲染成功', async () => {
    const projectDir = await createFakeProject()
    const agent = createFakeAgent(writeVideo)
    const fake = createRemotionSpawn(async (call, attempt) => {
      if (attempt === 1) {
        return { exitCode: 1, stderr: 'ReferenceError: missingHook is not defined at Video.tsx:12' }
      }
      return writeOutput(call, attempt)
    })
    const renderer = new RemotionVideoRenderer(options(projectDir), agent, {
      spawnProcess: fake.spawnProcess,
    })

    const result = await renderer.render(baseInput)

    expect(result.engine).toBe('remotion')
    expect(fake.renders()).toBe(2)
    expect(agent.calls.map(call => call.idempotencyKey)).toEqual([
      'gen-1-render-1-author-1',
      'gen-1-render-1-author-2',
    ])
    expect(agent.calls[1]?.prompt).toContain('【上一次渲染失败，需要修复】')
    expect(agent.calls[1]?.prompt).toContain('ReferenceError: missingHook is not defined')
  })

  it('修复后仍渲染失败时抛出包含输出尾部的错误', async () => {
    const projectDir = await createFakeProject()
    const agent = createFakeAgent(writeVideo)
    const fake = createRemotionSpawn(async (_call, attempt) => ({
      exitCode: 1,
      stderr: `Fatal bundle error on attempt ${attempt}: SECOND_FAILURE_MARKER`,
    }))
    const renderer = new RemotionVideoRenderer(options(projectDir), agent, {
      spawnProcess: fake.spawnProcess,
    })
    await expect(renderer.render(baseInput)).rejects.toThrow(
      /Remotion 渲染修复后仍失败：.*attempt 2: SECOND_FAILURE_MARKER/,
    )
    expect(agent.calls).toHaveLength(2)
    expect(fake.renders()).toBe(2)
  })

  it('ffprobe 报告的时长或尺寸不符时失败', async () => {
    const projectDir = await createFakeProject()
    const agent = createFakeAgent(writeVideo)
    const badDuration = createRemotionSpawn(writeOutput, {
      streams: [{ width: 720, height: 1280 }],
      format: { duration: '9.500' },
    })
    await expect(
      new RemotionVideoRenderer(options(projectDir), agent, {
        spawnProcess: badDuration.spawnProcess,
      }).render(baseInput),
    ).rejects.toThrow('时长不符')

    const badDims = createRemotionSpawn(writeOutput, {
      streams: [{ width: 1080, height: 1920 }],
      format: { duration: '10.1' },
    })
    await expect(
      new RemotionVideoRenderer(options(projectDir), agent, {
        spawnProcess: badDims.spawnProcess,
      }).render(baseInput),
    ).rejects.toThrow('尺寸不符：期望 720x1280，实际 1080x1920')
  })

  it('并发调用串行执行，前一个失败不影响后一个', async () => {
    const projectDir = await createFakeProject()
    const events: string[] = []
    const first = new RemotionVideoRenderer(
      options(projectDir),
      createFakeAgent(async () => {
        events.push('first-start')
        await new Promise(resolveDelay => setTimeout(resolveDelay, 25))
        events.push('first-fail')
        throw new Error('first boom')
      }),
    ).render({ ...baseInput, jobKey: 'job-first' })
    const second = new RemotionVideoRenderer(
      options(projectDir),
      createFakeAgent(async input => {
        events.push('second-start')
        await writeVideo(input)
      }),
      { spawnProcess: createRemotionSpawn().spawnProcess },
    ).render({ ...baseInput, jobKey: 'job-second' })

    await expect(first).rejects.toThrow('first boom')
    await expect(second).resolves.toMatchObject({ engine: 'remotion' })
    expect(events).toEqual(['first-start', 'first-fail', 'second-start'])
  })
})
