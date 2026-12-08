/**
 * @file 行业采集配置与分版位爆款内容迁移
 * @description 以行业采集配置（intel_topics，name_key 唯一）替换监控名单（删除 intel_watch_targets）；爆款内容去掉监控对象与官方账号标记，增加行业采集配置、版位、市场、语言、时长、开场钩子、Hashtag 与中文内容标签；用户画像改为按行业采集配置 × 版位 × 市场 × 语言分版本（topic_key、language_key 为空值占位，参与唯一索引）；情报资料与采集批次增加行业采集配置、市场与语言，采集批次另增 Hashtag、版位与爆款规律总结。旧的热门视频与画像无法换算为版位数据，迁移时清空（已提交的入库候选与知识条目不受影响），旧批次记录的视频 id 一并清空。由 migration:generate 生成后人工补充清理数据与删表语句。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class IntelTopicPlacement1796564555395 implements MigrationInterface {
  name = 'IntelTopicPlacement1796564555395'

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 旧数据按监控对象 × 平台组织，没有版位、内容标签等必填信息
    await queryRunner.query(`DELETE FROM "intel_audience_personas"`)
    await queryRunner.query(`DELETE FROM "intel_social_videos"`)
    await queryRunner.query(
      `UPDATE "intel_collections" SET "video_ids" = '[]'::jsonb WHERE "kind" = 'social'`,
    )
    await queryRunner.query(`DROP INDEX "public"."IDX_b4151b8a7521af2cb976926c90"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_a656b224ad64a069744d5c402b"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_2e6cb8ff83704641ead0dc5a70"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_e0c728e0cee51c483bf467e210"`)
    await queryRunner.query(
      `CREATE TABLE "intel_topics" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "name" character varying(100) NOT NULL, "name_key" character varying(100) NOT NULL, "keywords" jsonb NOT NULL DEFAULT '[]', "hashtags" jsonb NOT NULL DEFAULT '[]', "placements" jsonb NOT NULL DEFAULT '[]', "market" character varying(16) NOT NULL DEFAULT 'global', "language" character varying(16), "enabled" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_fd9bf74d159c906e7fadcf63391" PRIMARY KEY ("id")); COMMENT ON COLUMN "intel_topics"."name" IS '名称'; COMMENT ON COLUMN "intel_topics"."name_key" IS '规范化并转小写的名称，用于不区分大小写去重'; COMMENT ON COLUMN "intel_topics"."keywords" IS '热点资讯与爆款内容的检索关键词'; COMMENT ON COLUMN "intel_topics"."hashtags" IS '规范化后的 Hashtag，形如 #skincare'; COMMENT ON COLUMN "intel_topics"."placements" IS '要采集的爆款内容版位'; COMMENT ON COLUMN "intel_topics"."market" IS '目标市场，见 PublishMarket'; COMMENT ON COLUMN "intel_topics"."language" IS '内容语言，见 OutputLanguage；为空表示不限'; COMMENT ON COLUMN "intel_topics"."enabled" IS '是否启用；停用的配置不参与定时采集'; COMMENT ON COLUMN "intel_topics"."created_at" IS '创建时间'; COMMENT ON COLUMN "intel_topics"."updated_at" IS '更新时间'`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_0031d9613cba211ea8f08ce7f9" ON "intel_topics" ("name_key") `,
    )
    await queryRunner.query(`ALTER TABLE "intel_social_videos" DROP COLUMN "target_id"`)
    await queryRunner.query(`ALTER TABLE "intel_social_videos" DROP COLUMN "is_official"`)
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "target_ids"`)
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "platforms"`)
    await queryRunner.query(`ALTER TABLE "intel_audience_personas" DROP COLUMN "target_id"`)
    await queryRunner.query(`ALTER TABLE "intel_social_videos" ADD "topic_id" uuid`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."topic_id" IS '首次采集时关联的行业采集配置 id，手动输入关键词采集为空'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_social_videos" ADD "placement" character varying(32) NOT NULL`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."placement" IS '版位，见 SocialPlacement'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_social_videos" ADD "market" character varying(16) NOT NULL DEFAULT 'global'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."market" IS '目标市场，见 PublishMarket'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_social_videos" ADD "language" character varying(16)`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."language" IS '内容语言，见 OutputLanguage；为空表示不限'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_social_videos" ADD "duration_sec" integer`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."duration_sec" IS '时长（秒），图文帖或拿不到时为空'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_social_videos" ADD "hook_summary" text NOT NULL DEFAULT ''`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."hook_summary" IS '开场钩子摘要'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_social_videos" ADD "hashtags" jsonb NOT NULL DEFAULT '[]'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."hashtags" IS '原帖使用的 Hashtag'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_social_videos" ADD "content_tags" jsonb NOT NULL DEFAULT '[]'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."content_tags" IS 'Agent 归纳的中文内容标签'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_items" ADD "topic_id" uuid`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_items"."topic_id" IS '采集时关联的行业采集配置 id'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_items" ADD "market" character varying(16) NOT NULL DEFAULT 'global'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_items"."market" IS '目标市场，见 PublishMarket'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_items" ADD "language" character varying(16)`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_items"."language" IS '资料语言，见 OutputLanguage；为空表示未限定'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_collections" ADD "topic_id" uuid`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."topic_id" IS '关联的行业采集配置 id，未关联为空'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_collections" ADD "hashtags" jsonb NOT NULL DEFAULT '[]'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."hashtags" IS '爆款内容的检索 Hashtag（热点资讯为空）'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_collections" ADD "placements" jsonb NOT NULL DEFAULT '[]'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."placements" IS '爆款内容覆盖的版位（热点资讯为空）'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_collections" ADD "market" character varying(16) NOT NULL DEFAULT 'global'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."market" IS '目标市场，见 PublishMarket'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_collections" ADD "language" character varying(16)`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."language" IS '内容语言，见 OutputLanguage；为空表示不限'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_collections" ADD "trend_summary" jsonb`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."trend_summary" IS '爆款内容批次的爆款规律总结'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_collections" ADD "summary_error" text`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."summary_error" IS '爆款规律总结生成失败的原因'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_collections" ADD "summary_candidate_id" uuid`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."summary_candidate_id" IS '爆款规律总结提交入库审批后的候选 id'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_audience_personas" ADD "topic_id" uuid`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."topic_id" IS '行业采集配置 id，通用画像为空'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_audience_personas" ADD "topic_key" character varying(36) NOT NULL`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."topic_key" IS '行业采集配置 id，通用画像为 general；用于唯一索引'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_audience_personas" ADD "placement" character varying(32) NOT NULL`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."placement" IS '版位，见 SocialPlacement'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_audience_personas" ADD "market" character varying(16) NOT NULL`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."market" IS '目标市场，见 PublishMarket'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_audience_personas" ADD "language" character varying(16)`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."language" IS '内容语言，见 OutputLanguage；为空表示不限'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_audience_personas" ADD "language_key" character varying(16) NOT NULL`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."language_key" IS '内容语言，不限时为 any；用于唯一索引'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."url" IS '内容链接（已去掉跟踪参数）'`,
    )
    await queryRunner.query(`COMMENT ON COLUMN "intel_social_videos"."description" IS '文案或简介'`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."popularity_reason" IS 'Agent 对内容为什么爆的判断'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."first_collection_id" IS '首次采集到该内容的采集批次 id'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."last_collection_id" IS '最近一次采集到该内容的采集批次 id'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."kind" IS '类型：news 热点资讯，social 爆款内容'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."schedule_key" IS '每日定时采集的幂等键 <日期>-<配置 id>-<类型>，其他触发方式为空'`,
    )
    await queryRunner.query(`COMMENT ON COLUMN "intel_collections"."keywords" IS '检索关键词'`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."source_types" IS '采集的来源类型（爆款内容为空）'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."video_ids" IS '本批次采集到的爆款内容 id（含之前已采集过的）'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."persona_count" IS '爆款内容采集后生成的用户画像数'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."platform" IS '版位所属平台：tiktok、youtube、facebook、instagram'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."version" IS '版本号，同一配置 × 版位 × 市场 × 语言从 1 递增'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."collection_id" IS '触发生成的爆款内容采集批次 id，手动重新生成为空'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."video_count" IS '作为依据提供给 Agent 的内容数'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_844cd137da86d79ff22ce82d6e" ON "intel_social_videos" ("topic_id") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_791f4f0fc6498261a6424f08bc" ON "intel_social_videos" ("placement", "market") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_92bbf29fa056ad775cc30477e1" ON "intel_items" ("topic_id") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_4d7bcb4d3f60231ccef2b954e6" ON "intel_collections" ("topic_id") `,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_e521be0abe14ddbb5ae13994fd" ON "intel_audience_personas" ("collection_id", "placement") WHERE "collection_id" IS NOT NULL`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_d2b62249acf90a316e1e589d67" ON "intel_audience_personas" ("placement", "market", "language_key", "topic_key", "version") `,
    )
    await queryRunner.query(`DROP TABLE "intel_watch_targets"`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "intel_watch_targets" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "name" character varying(100) NOT NULL, "name_key" character varying(100) NOT NULL, "role" character varying(16) NOT NULL, "aliases" jsonb NOT NULL DEFAULT '[]', "keywords" jsonb NOT NULL DEFAULT '[]', "accounts" jsonb NOT NULL DEFAULT '[]', "enabled" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_15c1ee0dbbbc2ca60b40a336460" PRIMARY KEY ("id"))`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_e812ca39a42fb0b49c95b9c681" ON "intel_watch_targets" ("name_key") `,
    )
    // 按版位组织的内容与画像没有监控对象，回滚时只能清空
    await queryRunner.query(`DELETE FROM "intel_audience_personas"`)
    await queryRunner.query(`DELETE FROM "intel_social_videos"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_d2b62249acf90a316e1e589d67"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_e521be0abe14ddbb5ae13994fd"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_4d7bcb4d3f60231ccef2b954e6"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_92bbf29fa056ad775cc30477e1"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_791f4f0fc6498261a6424f08bc"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_844cd137da86d79ff22ce82d6e"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."video_count" IS '作为依据提供给 Agent 的视频数'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."collection_id" IS '触发生成的热门视频采集批次 id，手动重新生成为空'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."version" IS '版本号，同一监控对象 × 平台从 1 递增'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."platform" IS '平台：tiktok、youtube、facebook、instagram'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."persona_count" IS '热门视频采集后生成的用户画像数'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."video_ids" IS '本批次采集到的热门视频 id（含之前已采集过的）'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."source_types" IS '采集的来源类型（热门视频为空）'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."keywords" IS '采集关键词（热门视频为监控对象名称）'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."schedule_key" IS '每日定时采集的幂等键 <日期>-<类型>，其他触发方式为空'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."kind" IS '类型：news 热点资讯，social 热门视频'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."last_collection_id" IS '最近一次采集到该视频的采集批次 id'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."first_collection_id" IS '首次采集到该视频的采集批次 id'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."popularity_reason" IS 'Agent 对视频为什么热门的判断'`,
    )
    await queryRunner.query(`COMMENT ON COLUMN "intel_social_videos"."description" IS '视频描述'`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."url" IS '视频链接（已去掉跟踪参数）'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."language_key" IS '内容语言，不限时为 any；用于唯一索引'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_audience_personas" DROP COLUMN "language_key"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."language" IS '内容语言，见 OutputLanguage；为空表示不限'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_audience_personas" DROP COLUMN "language"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."market" IS '目标市场，见 PublishMarket'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_audience_personas" DROP COLUMN "market"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."placement" IS '版位，见 SocialPlacement'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_audience_personas" DROP COLUMN "placement"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."topic_key" IS '行业采集配置 id，通用画像为 general；用于唯一索引'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_audience_personas" DROP COLUMN "topic_key"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_audience_personas"."topic_id" IS '行业采集配置 id，通用画像为空'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_audience_personas" DROP COLUMN "topic_id"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."summary_candidate_id" IS '爆款规律总结提交入库审批后的候选 id'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "summary_candidate_id"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."summary_error" IS '爆款规律总结生成失败的原因'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "summary_error"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."trend_summary" IS '爆款内容批次的爆款规律总结'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "trend_summary"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."language" IS '内容语言，见 OutputLanguage；为空表示不限'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "language"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."market" IS '目标市场，见 PublishMarket'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "market"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."placements" IS '爆款内容覆盖的版位（热点资讯为空）'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "placements"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."hashtags" IS '爆款内容的检索 Hashtag（热点资讯为空）'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "hashtags"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."topic_id" IS '关联的行业采集配置 id，未关联为空'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "topic_id"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_items"."language" IS '资料语言，见 OutputLanguage；为空表示未限定'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_items" DROP COLUMN "language"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_items"."market" IS '目标市场，见 PublishMarket'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_items" DROP COLUMN "market"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_items"."topic_id" IS '采集时关联的行业采集配置 id'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_items" DROP COLUMN "topic_id"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."content_tags" IS 'Agent 归纳的中文内容标签'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_social_videos" DROP COLUMN "content_tags"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."hashtags" IS '原帖使用的 Hashtag'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_social_videos" DROP COLUMN "hashtags"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."hook_summary" IS '开场钩子摘要'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_social_videos" DROP COLUMN "hook_summary"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."duration_sec" IS '时长（秒），图文帖或拿不到时为空'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_social_videos" DROP COLUMN "duration_sec"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."language" IS '内容语言，见 OutputLanguage；为空表示不限'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_social_videos" DROP COLUMN "language"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."market" IS '目标市场，见 PublishMarket'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_social_videos" DROP COLUMN "market"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."placement" IS '版位，见 SocialPlacement'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_social_videos" DROP COLUMN "placement"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."topic_id" IS '首次采集时关联的行业采集配置 id，手动输入关键词采集为空'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_social_videos" DROP COLUMN "topic_id"`)
    await queryRunner.query(`ALTER TABLE "intel_audience_personas" ADD "target_id" uuid NOT NULL`)
    await queryRunner.query(
      `ALTER TABLE "intel_collections" ADD "platforms" jsonb NOT NULL DEFAULT '[]'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_collections" ADD "target_ids" jsonb NOT NULL DEFAULT '[]'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_social_videos" ADD "is_official" boolean NOT NULL DEFAULT false`,
    )
    await queryRunner.query(`ALTER TABLE "intel_social_videos" ADD "target_id" uuid NOT NULL`)
    await queryRunner.query(`DROP INDEX "public"."IDX_0031d9613cba211ea8f08ce7f9"`)
    await queryRunner.query(`DROP TABLE "intel_topics"`)
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_e0c728e0cee51c483bf467e210" ON "intel_audience_personas" ("collection_id", "platform", "target_id") WHERE (collection_id IS NOT NULL)`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_2e6cb8ff83704641ead0dc5a70" ON "intel_audience_personas" ("platform", "target_id", "version") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_a656b224ad64a069744d5c402b" ON "intel_social_videos" ("platform", "target_id") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_b4151b8a7521af2cb976926c90" ON "intel_social_videos" ("target_id") `,
    )
  }
}
