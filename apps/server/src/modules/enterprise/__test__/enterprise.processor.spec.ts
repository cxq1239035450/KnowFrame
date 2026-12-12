/**
 * @file 企业画像队列处理器测试
 * @description 验证画像任务分派、不可重试的外部错误转换、未知任务直接失败，以及只有最终失败时才把对应画像标记为失败。
 */
import { type Job, UnrecoverableError } from 'bullmq'
import { JobName } from '@enums/queue.enum'
import { IntegrationError } from '@integrations/integration.error'
import { EnterpriseProcessor } from '../enterprise.processor'

const WORKSPACE_ID = '00000000-0000-4000-8000-000000000001'

const jobOf = (name: string, data: unknown, attemptsMade = 0): Job =>
  ({ name, data, id: 'j1', attemptsMade, opts: { attempts: 3 } }) as unknown as Job

describe('EnterpriseProcessor', () => {
  let profiles: { run: jest.Mock; markFailed: jest.Mock }
  let processor: EnterpriseProcessor

  beforeEach(() => {
    profiles = { run: jest.fn(async () => ({ skipped: false })), markFailed: jest.fn() }
    processor = new EnterpriseProcessor(profiles as never)
  })

  it('按任务名分派', async () => {
    await processor.process(
      jobOf(JobName.ENTERPRISE_PROFILE, {
        workspaceId: WORKSPACE_ID,
        profileId: WORKSPACE_ID,
        attempt: 1,
      }),
    )
    expect(profiles.run).toHaveBeenCalledWith({
      workspaceId: WORKSPACE_ID,
      profileId: WORKSPACE_ID,
      attempt: 1,
    })
    await expect(processor.process(jobOf('other', {}))).rejects.toBeInstanceOf(UnrecoverableError)
  })

  it('画像与投递的工作空间不一致时，拒绝执行和失败回写', async () => {
    const task = jobOf(
      JobName.ENTERPRISE_PROFILE,
      {
        workspaceId: WORKSPACE_ID,
        profileId: '00000000-0000-4000-8000-000000000002',
        attempt: 1,
      },
      3,
    )
    await expect(processor.process(task)).rejects.toBeInstanceOf(UnrecoverableError)
    await processor.onFailed(task, new Error('timeout'))
    expect(profiles.run).not.toHaveBeenCalled()
    expect(profiles.markFailed).not.toHaveBeenCalled()
  })

  it('不可重试的外部错误转为 UnrecoverableError', async () => {
    profiles.run.mockRejectedValue(new IntegrationError('agent', 'bad schema', false))
    await expect(
      processor.process(
        jobOf(JobName.ENTERPRISE_PROFILE, {
          workspaceId: WORKSPACE_ID,
          profileId: WORKSPACE_ID,
          attempt: 1,
        }),
      ),
    ).rejects.toBeInstanceOf(UnrecoverableError)
  })

  it('只有最终失败才标记失败', async () => {
    const error = new Error('timeout')
    await processor.onFailed(
      jobOf(
        JobName.ENTERPRISE_PROFILE,
        { workspaceId: WORKSPACE_ID, profileId: WORKSPACE_ID, attempt: 1 },
        1,
      ),
      error,
    )
    expect(profiles.markFailed).not.toHaveBeenCalled()
    await processor.onFailed(
      jobOf(
        JobName.ENTERPRISE_PROFILE,
        { workspaceId: WORKSPACE_ID, profileId: WORKSPACE_ID, attempt: 1 },
        3,
      ),
      error,
    )
    expect(profiles.markFailed).toHaveBeenCalledWith(
      { workspaceId: WORKSPACE_ID, profileId: WORKSPACE_ID, attempt: 1 },
      error,
    )
    const unrecoverable = new UnrecoverableError('bad')
    await processor.onFailed(
      jobOf(
        JobName.ENTERPRISE_PROFILE,
        { workspaceId: WORKSPACE_ID, profileId: WORKSPACE_ID, attempt: 2 },
        1,
      ),
      unrecoverable,
    )
    expect(profiles.markFailed).toHaveBeenCalledWith(
      { workspaceId: WORKSPACE_ID, profileId: WORKSPACE_ID, attempt: 2 },
      unrecoverable,
    )
  })
})
