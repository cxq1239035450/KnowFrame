/**
 * @file 成片包装滤镜图测试
 * @description 验证自动生成配乐与素材库配乐的输入、旁白闪避、只保留原声时的侧链压低，以及过长滤镜图改用脚本文件。命令执行用替身，只检查参数。
 */
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ClipComposeInput } from '../compose/clip-composer'
import type { ComposePlan } from '../compose/compose-plan'
import { finishVideo, type FinishAudioOptions } from '../compose/finish-video'

const plan: ComposePlan = { args: [], textFiles: [], width: 1280, height: 720 }

function inputOf(finish: ClipComposeInput['finish']): ClipComposeInput {
  return {
    clips: [],
    shots: [
      { startSec: 0, endSec: 1.5, visual: 'a', caption: '第一句' },
      { startSec: 1.5, endSec: 3, visual: 'b', caption: '' },
    ],
    durationSec: 3,
    aspectRatio: '16:9',
    audio: true,
    burnCaptions: false,
    jobKey: 'finish-test',
    finish,
  }
}

describe('finishVideo', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'kf-finish-graph-'))
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  async function render(
    finish: ClipComposeInput['finish'],
    options?: FinishAudioOptions,
    font?: string,
  ): Promise<{ args: string[]; graph: string }> {
    const run = jest.fn<Promise<void>, [string[], number]>().mockResolvedValue()
    await finishVideo(inputOf(finish), dir, plan, font, undefined, run, options)
    const args = run.mock.calls[0]![0]
    const at = args.indexOf('-filter_complex')
    return { args, graph: at < 0 ? '' : args[at + 1]! }
  }

  it('不需要包装时直接返回原片，不执行命令', async () => {
    const run = jest.fn<Promise<void>, [string[], number]>()
    const result = await finishVideo(
      inputOf({ music: false, narration: false, titleCard: false }),
      dir,
      plan,
      undefined,
      undefined,
      run,
    )
    expect(result).toBe(join(dir, 'output.mp4'))
    expect(run).not.toHaveBeenCalled()
  })

  it('自动生成配乐：写入循环 PCM 并以固定音量混入', async () => {
    const { args, graph } = await render({ music: true, narration: false, titleCard: false })
    expect(existsSync(join(dir, 'score.pcm'))).toBe(true)
    expect(args.join(' ')).toContain('-stream_loop -1 -f s16le -ar 22050 -ac 1 -i score.pcm')
    expect(graph).toContain(
      '[1:a]atrim=duration=3,aresample=44100,pan=stereo|c0=c0|c1=c0,volume=0.75[t1]',
    )
    expect(graph).toContain('[0:a]volume=0.55[fx]')
    expect(graph).toContain('[fx][t1]amix=inputs=2')
    expect(graph).not.toContain('sidechaincompress')
  }, 90_000)

  it('素材库配乐：循环读取工作目录中的文件，先统一压低再套用音量', async () => {
    const { args, graph } = await render(
      { music: true, narration: false, titleCard: false },
      { musicFile: 'music.mp3' },
    )
    expect(existsSync(join(dir, 'score.pcm'))).toBe(false)
    expect(args.join(' ')).toContain('-stream_loop -1 -i music.mp3')
    expect(graph).toContain(
      '[1:a]atrim=duration=3,aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,' +
        'volume=0.5,volume=0.75[t1]',
    )
    expect(args.slice(-5)).toEqual([
      '-t',
      '3',
      '-movflags',
      '+faststart',
      join(dir, 'finished.mp4'),
    ])
  })

  it('开启旁白时按字幕时间窗逐帧压低配乐，原声不走侧链', async () => {
    await writeFile(join(dir, 'voice.pcm'), Buffer.alloc(0))
    const { args, graph } = await render(
      { music: true, narration: true, titleCard: false },
      { musicFile: 'music.wav', clipAudio: true },
    )
    expect(args.join(' ')).toContain('-i voice.pcm')
    expect(graph).toContain(
      '[1:a]atrim=duration=3,aresample=44100,pan=stereo|c0=c0|c1=c0,volume=1[t1]',
    )
    expect(graph).toContain(
      "volume=0.5,volume='0.7-0.48*(clip((t+0.15)/0.15,0,1)*clip((1.65-t)/0.15,0,1))':eval=frame[t2]",
    )
    expect(graph).toContain('[0:a]volume=0.19[fx]')
    expect(graph).not.toContain('sidechaincompress')
  })

  it('只保留原声时用原声做侧链压低配乐', async () => {
    const { graph } = await render(
      { music: true, narration: false, titleCard: false },
      { musicFile: 'music.m4a', clipAudio: true },
    )
    expect(graph.startsWith('[0:a]aresample=44100,')).toBe(true)
    expect(graph).toContain('asplit=2[fxsrc][sc]')
    expect(graph).toContain('volume=0.75[m1]')
    expect(graph).toContain('[m1][sc]sidechaincompress=')
    expect(graph).toContain('[fxsrc]volume=0.55[fx]')
    expect(graph.match(/\[0:a\]/g)).toHaveLength(1)
  })

  it('素材都没有声音时不做侧链', async () => {
    const { graph } = await render(
      { music: true, narration: false, titleCard: false },
      { musicFile: 'music.ogg', clipAudio: false },
    )
    expect(graph).not.toContain('asplit')
    expect(graph).toContain('[0:a]volume=0.55[fx]')
  })

  it('滤镜图过长时写入脚本文件，避免超出命令行长度', async () => {
    const font = join(dir, 'f'.repeat(17000) + '.ttf')
    const { args, graph } = await render(
      { music: true, narration: false, titleCard: true },
      { musicFile: 'music.mp3' },
      font,
    )
    expect(graph).toBe('')
    expect(args).toContain('-filter_complex_script')
    const script = await readFile(join(dir, 'finish-filters.txt'), 'utf8')
    expect(script).toContain('drawtext=fontfile=')
    expect(script).toContain('volume=0.5,volume=0.75[t1]')
  })
})
