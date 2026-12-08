/**
 * @file 热门视频与用户画像迁移
 * @description 创建监控名单（name_key 唯一）、热门视频（url_key 唯一，按监控对象与平台建索引）与用户画像（监控对象 × 平台 × 版本唯一，采集批次触发时批次 × 监控对象 × 平台唯一）三张表，并为采集批次增加类型、触发方式、监控对象、平台、本批次视频、画像数与每日定时幂等键；已有的任务触发批次回填 trigger=task。手写迁移，列定义与实体元数据保持一致，之后生成迁移不应再出现差异。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

interface ColumnSpec {
  name: string
  definition: string
  comment: string
}

const COLLECTION_COLUMNS: readonly ColumnSpec[] = [
  {
    name: 'kind',
    definition: `character varying(16) NOT NULL DEFAULT 'news'`,
    comment: '类型：news 热点资讯，social 热门视频',
  },
  {
    name: 'trigger',
    definition: `character varying(16) NOT NULL DEFAULT 'manual'`,
    comment: '触发方式：manual 手动，schedule 每日定时，task 任务编排',
  },
  {
    name: 'schedule_key',
    definition: 'character varying(64)',
    comment: '每日定时采集的幂等键 <日期>-<类型>，其他触发方式为空',
  },
  {
    name: 'target_ids',
    definition: `jsonb NOT NULL DEFAULT '[]'`,
    comment: '热门视频覆盖的监控对象 id',
  },
  {
    name: 'platforms',
    definition: `jsonb NOT NULL DEFAULT '[]'`,
    comment: '热门视频覆盖的平台',
  },
  {
    name: 'video_ids',
    definition: `jsonb NOT NULL DEFAULT '[]'`,
    comment: '本批次采集到的热门视频 id（含之前已采集过的）',
  },
  {
    name: 'persona_count',
    definition: `integer NOT NULL DEFAULT '0'`,
    comment: '热门视频采集后生成的用户画像数',
  },
]

const COLLECTION_COMMENTS: readonly ColumnSpec[] = [
  { name: 'keywords', definition: '', comment: '采集关键词（热门视频为监控对象名称）' },
  { name: 'source_types', definition: '', comment: '采集的来源类型（热门视频为空）' },
]

const PREVIOUS_COLLECTION_COMMENTS: readonly ColumnSpec[] = [
  { name: 'keywords', definition: '', comment: '采集关键词' },
  { name: 'source_types', definition: '', comment: '采集的来源类型' },
]

const TARGET_COLUMNS: readonly ColumnSpec[] = [
  { name: 'id', definition: 'uuid NOT NULL DEFAULT gen_random_uuid()', comment: '' },
  { name: 'name', definition: 'character varying(100) NOT NULL', comment: '名称' },
  {
    name: 'name_key',
    definition: 'character varying(100) NOT NULL',
    comment: '去空白并转小写的名称，用于不区分大小写去重',
  },
  {
    name: 'role',
    definition: 'character varying(16) NOT NULL',
    comment: '角色：own 自家品牌，competitor 竞品',
  },
  { name: 'aliases', definition: `jsonb NOT NULL DEFAULT '[]'`, comment: '品牌别名、产品名' },
  { name: 'keywords', definition: `jsonb NOT NULL DEFAULT '[]'`, comment: '额外的搜索关键词' },
  {
    name: 'accounts',
    definition: `jsonb NOT NULL DEFAULT '[]'`,
    comment: '各社媒平台的账号（平台、账号名、链接）',
  },
  {
    name: 'enabled',
    definition: 'boolean NOT NULL DEFAULT true',
    comment: '是否启用；停用的对象不参与定时采集',
  },
  {
    name: 'created_at',
    definition: 'TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()',
    comment: '创建时间',
  },
  {
    name: 'updated_at',
    definition: 'TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()',
    comment: '更新时间',
  },
]

const VIDEO_COLUMNS: readonly ColumnSpec[] = [
  { name: 'id', definition: 'uuid NOT NULL DEFAULT gen_random_uuid()', comment: '' },
  { name: 'target_id', definition: 'uuid NOT NULL', comment: '所属监控对象 id' },
  {
    name: 'platform',
    definition: 'character varying(16) NOT NULL',
    comment: '平台：tiktok、youtube、facebook、instagram',
  },
  { name: 'url', definition: 'text NOT NULL', comment: '视频链接（已去掉跟踪参数）' },
  {
    name: 'url_key',
    definition: 'character varying(64) NOT NULL',
    comment: '平台 + 归一化链接的 sha256，用于去重',
  },
  { name: 'account_name', definition: 'character varying(200) NOT NULL', comment: '发布账号名称' },
  { name: 'account_url', definition: 'text', comment: '发布账号链接' },
  {
    name: 'is_official',
    definition: 'boolean NOT NULL DEFAULT false',
    comment: '是否为监控对象的官方账号发布',
  },
  { name: 'title', definition: 'character varying(500) NOT NULL', comment: '标题' },
  { name: 'description', definition: `text NOT NULL DEFAULT ''`, comment: '视频描述' },
  { name: 'published_at', definition: 'TIMESTAMP WITH TIME ZONE', comment: '原始发布时间' },
  { name: 'views', definition: 'bigint', comment: '播放量，页面上拿不到时为空' },
  { name: 'likes', definition: 'bigint', comment: '点赞数，页面上拿不到时为空' },
  { name: 'comments', definition: 'bigint', comment: '评论数，页面上拿不到时为空' },
  { name: 'shares', definition: 'bigint', comment: '分享数，页面上拿不到时为空' },
  {
    name: 'sample_comments',
    definition: `jsonb NOT NULL DEFAULT '[]'`,
    comment: '从页面摘录的评论样本',
  },
  {
    name: 'popularity_reason',
    definition: `text NOT NULL DEFAULT ''`,
    comment: 'Agent 对视频为什么热门的判断',
  },
  {
    name: 'first_collection_id',
    definition: 'uuid NOT NULL',
    comment: '首次采集到该视频的采集批次 id',
  },
  {
    name: 'last_collection_id',
    definition: 'uuid NOT NULL',
    comment: '最近一次采集到该视频的采集批次 id',
  },
  {
    name: 'first_seen_at',
    definition: 'TIMESTAMP WITH TIME ZONE NOT NULL',
    comment: '首次采集时间',
  },
  {
    name: 'last_seen_at',
    definition: 'TIMESTAMP WITH TIME ZONE NOT NULL',
    comment: '最近一次采集时间',
  },
  {
    name: 'created_at',
    definition: 'TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()',
    comment: '创建时间',
  },
  {
    name: 'updated_at',
    definition: 'TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()',
    comment: '更新时间',
  },
]

const PERSONA_COLUMNS: readonly ColumnSpec[] = [
  { name: 'id', definition: 'uuid NOT NULL DEFAULT gen_random_uuid()', comment: '' },
  { name: 'target_id', definition: 'uuid NOT NULL', comment: '监控对象 id' },
  {
    name: 'platform',
    definition: 'character varying(16) NOT NULL',
    comment: '平台：tiktok、youtube、facebook、instagram',
  },
  {
    name: 'version',
    definition: 'integer NOT NULL',
    comment: '版本号，同一监控对象 × 平台从 1 递增',
  },
  {
    name: 'status',
    definition: 'character varying(16) NOT NULL',
    comment: '状态：generating 推断中，completed 已完成，failed 失败',
  },
  { name: 'profile', definition: 'jsonb', comment: 'Agent 推断的画像内容' },
  { name: 'error', definition: 'text', comment: '推断失败的原因' },
  { name: 'engine', definition: 'character varying(64)', comment: '完成推断的 Agent 引擎' },
  {
    name: 'collection_id',
    definition: 'uuid',
    comment: '触发生成的热门视频采集批次 id，手动重新生成为空',
  },
  {
    name: 'video_count',
    definition: `integer NOT NULL DEFAULT '0'`,
    comment: '作为依据提供给 Agent 的视频数',
  },
  { name: 'candidate_id', definition: 'uuid', comment: '提交入库审批后生成的知识库候选 id' },
  {
    name: 'created_at',
    definition: 'TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()',
    comment: '创建时间',
  },
  {
    name: 'updated_at',
    definition: 'TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()',
    comment: '更新时间',
  },
]

async function createTable(
  queryRunner: QueryRunner,
  table: string,
  primaryKey: string,
  columns: readonly ColumnSpec[],
): Promise<void> {
  const definitions = columns.map(column => `"${column.name}" ${column.definition}`).join(', ')
  await queryRunner.query(
    `CREATE TABLE "${table}" (${definitions}, CONSTRAINT "${primaryKey}" PRIMARY KEY ("id"))`,
  )
  await commentColumns(queryRunner, table, columns)
}

async function commentColumns(
  queryRunner: QueryRunner,
  table: string,
  columns: readonly ColumnSpec[],
): Promise<void> {
  for (const column of columns) {
    if (!column.comment) continue
    await queryRunner.query(`COMMENT ON COLUMN "${table}"."${column.name}" IS '${column.comment}'`)
  }
}

export class IntelSocial1796300200000 implements MigrationInterface {
  name = 'IntelSocial1796300200000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await createTable(
      queryRunner,
      'intel_watch_targets',
      'PK_15c1ee0dbbbc2ca60b40a336460',
      TARGET_COLUMNS,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_e812ca39a42fb0b49c95b9c681" ON "intel_watch_targets" ("name_key") `,
    )

    await createTable(
      queryRunner,
      'intel_social_videos',
      'PK_15fb67effc363219f2673dd0a08',
      VIDEO_COLUMNS,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_b4151b8a7521af2cb976926c90" ON "intel_social_videos" ("target_id") `,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_5ce0ac185602449c03e19f7446" ON "intel_social_videos" ("url_key") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_a656b224ad64a069744d5c402b" ON "intel_social_videos" ("target_id", "platform") `,
    )

    await createTable(
      queryRunner,
      'intel_audience_personas',
      'PK_c2c7d06084a63b6f0a62b8583c7',
      PERSONA_COLUMNS,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_2e6cb8ff83704641ead0dc5a70" ON "intel_audience_personas" ("target_id", "platform", "version") `,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_e0c728e0cee51c483bf467e210" ON "intel_audience_personas" ("collection_id", "target_id", "platform") WHERE "collection_id" IS NOT NULL`,
    )

    for (const column of COLLECTION_COLUMNS) {
      await queryRunner.query(
        `ALTER TABLE "intel_collections" ADD "${column.name}" ${column.definition}`,
      )
    }
    await commentColumns(queryRunner, 'intel_collections', [
      ...COLLECTION_COLUMNS,
      ...COLLECTION_COMMENTS,
    ])
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_7b4f4e75057f5196c5e5de9d7c" ON "intel_collections" ("schedule_key") `,
    )
    await queryRunner.query(
      `UPDATE "intel_collections" SET "trigger" = 'task' WHERE "task_id" IS NOT NULL`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_7b4f4e75057f5196c5e5de9d7c"`)
    for (const column of [...COLLECTION_COLUMNS].reverse()) {
      await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "${column.name}"`)
    }
    await commentColumns(queryRunner, 'intel_collections', PREVIOUS_COLLECTION_COMMENTS)
    await queryRunner.query(`DROP TABLE "intel_audience_personas"`)
    await queryRunner.query(`DROP TABLE "intel_social_videos"`)
    await queryRunner.query(`DROP TABLE "intel_watch_targets"`)
  }
}
