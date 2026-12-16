/**
 * @file 行业采集配置定时设置迁移
 * @description intel_topics 增加定时频率、执行时刻、每周执行日与定时采集内容五列；已有配置迁移为每天 08:00、热点资讯与爆款内容都采，与原全局每日定时一致。加列时同步重建工作空间视图；采集批次的触发方式与幂等键列说明改为按执行时刻。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView } from '../common/workspace/workspace-view'

const COLUMNS: [string, string, string][] = [
  [
    'schedule_frequency',
    `character varying(16) NOT NULL DEFAULT 'daily'`,
    '定时频率，见 IntelScheduleFrequency；manual 表示只手动采集',
  ],
  [
    'schedule_times',
    `jsonb NOT NULL DEFAULT '["08:00"]'`,
    '每天的执行时刻（HH:mm，按 INTEL_SCHEDULE_TZ），升序',
  ],
  [
    'schedule_weekdays',
    `jsonb NOT NULL DEFAULT '[1]'`,
    '每周执行日（ISO 星期，1 为周一），只在每周频率下使用',
  ],
  ['collect_news', 'boolean NOT NULL DEFAULT true', '定时采集是否采热点资讯'],
  ['collect_social', 'boolean NOT NULL DEFAULT true', '定时采集是否采爆款内容'],
]

async function commentCollections(
  runner: QueryRunner,
  trigger: string,
  scheduleKey: string,
): Promise<void> {
  await runner.query(`COMMENT ON COLUMN public.intel_collections.trigger IS '${trigger}'`)
  await runner.query(`COMMENT ON COLUMN public.intel_collections.schedule_key IS '${scheduleKey}'`)
}

export class IntelTopicSchedule1799200000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'intel_topics', 'workspace_id', async () => {
      for (const [name, definition, comment] of COLUMNS) {
        await runner.query(
          `ALTER TABLE public.intel_topics ADD IF NOT EXISTS "${name}" ${definition}`,
        )
        await runner.query(`COMMENT ON COLUMN public.intel_topics.${name} IS '${comment}'`)
      }
      await runner.query(
        `COMMENT ON COLUMN public.intel_topics.enabled IS '是否启用；停用的配置不参与定时采集'`,
      )
    })
    await commentCollections(
      runner,
      '触发方式：manual 手动，schedule 定时',
      '定时采集的幂等键 <本地日期>-<HHmm>-<配置 id>-<类型>，其他触发方式为空',
    )
  }

  async down(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'intel_topics', 'workspace_id', async () => {
      for (const [name] of [...COLUMNS].reverse()) {
        await runner.query(`ALTER TABLE public.intel_topics DROP COLUMN IF EXISTS "${name}"`)
      }
    })
    await commentCollections(
      runner,
      '触发方式：manual 手动，schedule 每日定时',
      '每日定时采集的幂等键 <日期>-<配置 id>-<类型>，其他触发方式为空',
    )
  }
}
