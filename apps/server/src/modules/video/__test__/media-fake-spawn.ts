/**
 * @file 渲染测试用的假进程
 * @description 替代 child_process.spawn：记录调用参数，按测试给出的处理函数产生输出与退出码，让渲染器测试不启动真实的 ffmpeg、ffprobe 或 Remotion。
 */
import type { ChildProcess, SpawnOptions } from 'child_process'
import { EventEmitter } from 'events'
import { PassThrough } from 'stream'
import type { SpawnProcess } from '../media/process.util'

export interface FakeSpawnCall {
  command: string
  args: string[]
  options: SpawnOptions
}

export interface FakeSpawnOutcome {
  exitCode: number
  stdout?: string
  stderr?: string
}

/** callIndex 从 1 开始，按所有调用累计 */
export type FakeSpawnHandler = (
  call: FakeSpawnCall,
  callIndex: number,
) => FakeSpawnOutcome | Promise<FakeSpawnOutcome>

export interface FakeSpawn {
  spawnProcess: SpawnProcess
  calls: FakeSpawnCall[]
}

export function createFakeSpawn(handler: FakeSpawnHandler): FakeSpawn {
  const calls: FakeSpawnCall[] = []
  const spawnProcess: SpawnProcess = (command, args, options) => {
    const call: FakeSpawnCall = { command, args: [...args], options }
    calls.push(call)
    const index = calls.length
    const stdout = new PassThrough()
    const stderr = new PassThrough()
    const child = Object.assign(new EventEmitter(), {
      stdout,
      stderr,
      pid: undefined,
      kill: (): boolean => true,
      unref: (): void => undefined,
    })
    setImmediate(() => {
      Promise.resolve()
        .then(() => handler(call, index))
        .then(outcome => {
          if (outcome.stdout) stdout.write(outcome.stdout)
          if (outcome.stderr) stderr.write(outcome.stderr)
          stdout.end()
          stderr.end()
          setImmediate(() => child.emit('close', outcome.exitCode, null))
        })
        .catch((error: unknown) => child.emit('error', error))
    })
    return child as unknown as ChildProcess
  }
  return { spawnProcess, calls }
}
