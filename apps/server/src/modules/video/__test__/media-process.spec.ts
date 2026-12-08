/**
 * @file 本地命令执行工具测试
 * @description 用当前 Node 可执行文件运行小脚本，验证输出捕获、非零退出、超时结束进程与取消。
 */
import { ProcessError, runProcess } from '../media/process.util'

const node = process.execPath

describe('runProcess', () => {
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
