/**
 * @file Wiki 发布服务
 * @description 把审核通过的作品与复盘渲染为 markdown，按 <归档前缀>/<任务 id> 路径创建或更新 Wiki 页面；按路径幂等，重试不会产生重复页面。由 knowledge 队列处理器调用；下发发布任务的原调用方（任务编排）已移除，当前不会产生发布任务。
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { WIKI_PORT, type UpsertWikiPageResult, type WikiPort } from '@integrations/wiki/wiki.port'
import type { ArchiveWorkInput } from '../ingest/knowledge-ingest.service'

const escapeCell = (text: string): string => text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')

export function buildWorkMarkdown(input: ArchiveWorkInput): string {
  const { deliverable } = input
  const storyboard = deliverable.storyboard.length
    ? [
        '| # | 画面 | 旁白 | 时长 |',
        '| --- | --- | --- | --- |',
        ...deliverable.storyboard.map(
          scene =>
            `| ${scene.index + 1} | ${escapeCell(scene.description)} | ${escapeCell(scene.narration)} | ${scene.durationSec}s |`,
        ),
      ].join('\n')
    : '无'
  const qcIssues = deliverable.qc.issues.length
    ? deliverable.qc.issues
        .map(issue => `- \`${issue.timecode}\` ${issue.type}：${issue.description}`)
        .join('\n')
    : '- 未发现问题'
  const citations = deliverable.citations.length
    ? deliverable.citations
        .map(
          c =>
            `- ${c.sourceUrl ? `[${c.title}](${c.sourceUrl})` : c.title}（条目 \`${c.entryId}\` · 第 ${c.version} 版）`,
        )
        .join('\n')
    : '- 无'

  return [
    `# ${input.title}`,
    `> 由 KnowFrame 自动归档 · 任务 \`${input.taskId}\` · 第 ${input.round + 1} 轮通过审核`,
    '## 需求',
    input.requirement,
    '## 脚本',
    deliverable.script,
    '## 分镜',
    storyboard,
    '## 质检',
    `得分 **${deliverable.qc.score}**（${deliverable.qc.passed ? '通过' : '未通过'}）`,
    qcIssues,
    '## 审核',
    `- 返工轮数：${input.round}`,
    `- 审核意见：${input.reviewComments || '无'}`,
    '## 引用资料',
    citations,
    '## 产物',
    `- 成片：\`${deliverable.videoKey}\``,
    `- 配音：\`${deliverable.voiceoverKey}\``,
  ].join('\n\n')
}

@Injectable()
export class KnowledgeWikiPublishService {
  private readonly logger = new Logger(KnowledgeWikiPublishService.name)
  private readonly archivePrefix: string

  constructor(
    @Inject(WIKI_PORT) private readonly wiki: WikiPort,
    config: ConfigService<Env, true>,
  ) {
    this.archivePrefix = config.get('WIKI_ARCHIVE_PATH_PREFIX', { infer: true })
  }

  async publish(input: ArchiveWorkInput): Promise<UpsertWikiPageResult> {
    const result = await this.wiki.upsertPage({
      path: `${this.archivePrefix}/${input.taskId}`,
      title: input.title,
      description: `KnowFrame 归档作品 · 质检 ${input.deliverable.qc.score} 分 · 返工 ${input.round} 轮`,
      content: buildWorkMarkdown(input),
      tags: ['knowframe', 'archive'],
    })
    this.logger.log({
      msg: '作品已发布到 Wiki',
      taskId: input.taskId,
      url: result.url,
      created: result.created,
    })
    return result
  }
}
