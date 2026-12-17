/**
 * @file 本地命令执行工具测试
 * @description 使用本地 Node 进程树与跨平台替身验证输出捕获、非零退出、超时和取消清理；进程树清理在两个进程都启动后再取消，不依赖机器速度。
 */
import { ChildProcess, spawn } from 'child_process'
import { ProcessError, runProcess, type SpawnProcess } from '../media/process.util'

const node = process.execPath

describe('runProcess', () => {
  it.each(['linux', 'win32'] as const)('%s 取消时清理整个进程树', async platform => {
    const child = new ChildProcess()
    Object.defineProperty(child, 'pid', { value: 4321 })
    const spawnProcess = jest
      .fn()
      .mockReturnValueOnce(child)
      .mockReturnValueOnce(new ChildProcess())
    const killGroup = jest.fn()
    const controller = new AbortController()
    const pending = runProcess('renderer', [], {
      label: '渲染',
      timeoutMs: 10000,
      signal: controller.signal,
      platform,
      spawnProcess,
      killGroup,
    })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ cancelled: true })
    expect(spawnProcess.mock.calls[0]?.[2]).toMatchObject({ detached: platform !== 'win32' })
    if (platform === 'win32') {
      expect(spawnProcess).toHaveBeenCalledWith('taskkill', ['/PID', '4321', '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      })
      expect(killGroup).not.toHaveBeenCalled()
    } else {
      expect(killGroup).toHaveBeenCalledWith(-4321, 'SIGKILL')
    }
  })

  it('返回完整 stdout 与合并后的输出尾部', async () => {
    const result = await runProcess(
      node,
      ['-e', 'process.stdout.write("{\\"ok\\":true}"); process.stderr.write("warn")'],
      { label: '测试命令', timeoutMs: 10_000 },
    )
    expect(JSON.parse(result.stdout)).toEqual({ ok: true })
    expect(result.outputTail).toContain('warn')
  })

  it('非零退出时抛出带输出尾部的 ProcessError', async () => {
    const error = await runProcess(node, ['-e', 'console.error("boom"); process.exit(3)'], {
      label: '测试命令',
      timeoutMs: 10_000,
    }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ProcessError)
    expect((error as ProcessError).message).toBe('测试命令失败（退出码 3）：boom')
    expect((error as ProcessError).outputTail).toBe('boom')
    expect((error as ProcessError).timedOut).toBe(false)
  })

  it('超时时结束进程并标记 timedOut', async () => {
    const error = await runProcess(node, ['-e', 'setTimeout(() => {}, 30000)'], {
      label: '测试命令',
      timeoutMs: 300,
    }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ProcessError)
    expect((error as ProcessError).timedOut).toBe(true)
    expect((error as ProcessError).message).toBe('测试命令超时（300 ms）')
  })

  it('取消后本地 Node 进程及其子进程均退出', async () => {
    // 超时与取消共用同一清理逻辑；等两个进程都启动后再取消，避免机器繁忙时进程树尚未建好就被结束。
    const script = `
      const child = require('node:child_process').spawn(process.execPath,
        ['-e', 'setTimeout(() => {}, 30000)'])
      child.on('spawn', () => console.log(process.pid, child.pid))
    `
    const controller = new AbortController()
    let printed = ''
    let pids: number[] = []
    const spawnProcess: SpawnProcess = (command, args, options) => {
      const child = spawn(command, args, options)
      child.stdout?.on('data', (chunk: Buffer | string) => {
        printed += String(chunk)
        const match = /^(\d+) (\d+)\r?\n/.exec(printed)
        if (match) {
          pids = [Number(match[1]), Number(match[2])]
          controller.abort()
        }
      })
      return child
    }
    const error: unknown = await runProcess(node, ['-e', script], {
      label: '进程树',
      timeoutMs: 20_000,
      signal: controller.signal,
      spawnProcess,
    }).catch((reason: unknown) => reason)
    if (!(error instanceof ProcessError)) throw new Error('进程树未结束')
    expect(error.cancelled).toBe(true)
    expect(pids).toHaveLength(2)
    const running = (pid: number): boolean => {
      try {
        return process.kill(pid, 0)
      } catch (cause) {
        if ((cause as NodeJS.ErrnoException).code === 'ESRCH') return false
        throw cause
      }
    }
    try {
      // Windows 并行跑全量单测时 taskkill /T 枚举进程树耗时可能超过 5 秒，留足等待窗口避免高负载误报
      const deadline = Date.now() + 20_000
      while (pids.some(running) && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 50))
      }
      expect(pids.filter(running)).toEqual([])
    } finally {
      for (const pid of pids) {
        try {
          process.kill(pid, 'SIGKILL')
        } catch {
          // 已退出时忽略 ESRCH
        }
      }
    }
  }, 30_000)

  it('取消时标记 cancelled，已取消的信号不会启动进程', async () => {
    const controller = new AbortController()
    const pending = runProcess(node, ['-e', 'setTimeout(() => {}, 30000)'], {
      label: '测试命令',
      timeoutMs: 10_000,
      signal: controller.signal,
    }).catch((e: unknown) => e)
    controller.abort()
    const error = await pending
    expect((error as ProcessError).cancelled).toBe(true)

    const spawnProcess = jest.fn()
    await expect(
      runProcess(node, [], {
        label: '测试命令',
        timeoutMs: 10_000,
        signal: controller.signal,
        spawnProcess,
      }),
    ).rejects.toThrow('测试命令已取消')
    expect(spawnProcess).not.toHaveBeenCalled()
  })

  it('命令不存在时给出无法启动的说明', async () => {
    await expect(
      runProcess('knowframe-command-that-does-not-exist', [], {
        label: '测试命令',
        timeoutMs: 10_000,
      }),
    ).rejects.toThrow('无法启动测试命令进程（knowframe-command-that-does-not-exist）')
  })
})
