/**
 * @file 知识库任务动态测试
 * @description 覆盖入库候选评估中、评估完成待审批、评估失败与已人工审批时的任务动态。
 */
import {
  KnowledgeAssessmentRecommendation,
  KnowledgeCandidateStatus,
  TaskActivityState,
} from '@knowframe/shared'
import { type CandidateTaskRow, candidateTask } from '../overview/knowledge-task-activities'

const candidate = (overrides: Partial<CandidateTaskRow> = {}): CandidateTaskRow => ({
  id: 'k1',
  title: '三通阀选型指南',
  status: KnowledgeCandidateStatus.ASSESSING,
  assessment: null,
  assessError: null,
  assessAttempt: 1,
  createdAt: new Date('2026-12-08T01:00:00Z'),
  updatedAt: new Date('2026-12-08T01:10:00Z'),
  ...overrides,
})

describe('knowledge task activities', () => {
  it('评估中算运行中，key 带评估次数', () => {
    expect(candidateTask(candidate())).toMatchObject({
      key: 'knowledge-assessment-k1-1',
      state: TaskActivityState.RUNNING,
      description: '三通阀选型指南 · Agent 评估中',
    })
  })

  it('评估完成待审批时带建议与分数，失败时带原因', () => {
    expect(
      candidateTask(
        candidate({
          status: KnowledgeCandidateStatus.PENDING,
          assessment: {
            recommendation: KnowledgeAssessmentRecommendation.ACCEPT,
            score: 86,
            reasons: ['来源可靠'],
            suggestedTitle: null,
            engine: 'mock',
            assessedAt: '2026-12-08T01:10:00.000Z',
          },
        }),
      ),
    ).toMatchObject({
      state: TaskActivityState.SUCCEEDED,
      description: '三通阀选型指南 · 建议通过（86 分），待人工审批',
    })
    expect(
      candidateTask(candidate({ status: KnowledgeCandidateStatus.FAILED, assessError: '超时' }))
        ?.description,
    ).toBe('三通阀选型指南 · 评估失败：超时')
  })

  it('已人工审批的候选不算任务', () => {
    expect(candidateTask(candidate({ status: KnowledgeCandidateStatus.APPROVED }))).toBeNull()
    expect(candidateTask(candidate({ status: KnowledgeCandidateStatus.REJECTED }))).toBeNull()
  })
})
