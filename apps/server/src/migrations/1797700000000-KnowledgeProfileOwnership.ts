/**
 * @file 知识库企业归属迁移
 * @description 知识条目与入库候选增加归属企业画像（profile_id，为空表示通用内容）。历史数据回填：企业画像条目与候选按元数据中的画像 id 归属；其余标题、正文或行业元数据与阀门相关的内容归属德谦盛（官网 dqsvalve.com）的企业画像，该画像不存在时不回填。不加外键：knowledge 模块不依赖 enterprise 模块的表。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

const VALVE_PATTERN = `'阀|valve'`
const UUID_PATTERN = `'^[0-9a-fA-F-]{36}$'`

export class KnowledgeProfileOwnership1797700000000 implements MigrationInterface {
  name = 'KnowledgeProfileOwnership1797700000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['knowledge_entries', 'knowledge_candidates']) {
      await queryRunner.query(`ALTER TABLE "${table}" ADD "profile_id" uuid`)
      await queryRunner.query(
        `COMMENT ON COLUMN "${table}"."profile_id" IS '归属企业画像 id；为空表示通用内容，对所有企业可见'`,
      )
      await queryRunner.query(`CREATE INDEX "IDX_${table}_profile_id" ON "${table}" ("profile_id")`)
    }

    await queryRunner.query(`
      UPDATE "knowledge_candidates" c SET "profile_id" = p."id"
      FROM "enterprise_profiles" p
      WHERE c."source" = 'enterprise-profile'
        AND c."metadata" ->> 'profileId' ~ ${UUID_PATTERN}
        AND p."id" = (c."metadata" ->> 'profileId')::uuid`)
    await queryRunner.query(`
      UPDATE "knowledge_entries" e SET "profile_id" = p."id"
      FROM "knowledge_versions" v, "enterprise_profiles" p
      WHERE e."kind" = 'enterprise' AND v."entry_id" = e."id" AND v."version" = e."current_version"
        AND v."metadata" ->> 'profileId' ~ ${UUID_PATTERN}
        AND p."id" = (v."metadata" ->> 'profileId')::uuid`)

    const owner = `(SELECT "id" FROM "enterprise_profiles" WHERE "website_host" ILIKE '%dqsvalve%' ORDER BY "created_at" LIMIT 1)`
    await queryRunner.query(`
      UPDATE "knowledge_entries" e SET "profile_id" = ${owner}
      FROM "knowledge_versions" v
      WHERE e."profile_id" IS NULL AND ${owner} IS NOT NULL
        AND v."entry_id" = e."id" AND v."version" = e."current_version"
        AND (e."title" ~* ${VALVE_PATTERN} OR v."content" ~* ${VALVE_PATTERN}
          OR v."metadata"::text ~* ${VALVE_PATTERN})`)
    await queryRunner.query(`
      UPDATE "knowledge_candidates" c SET "profile_id" = ${owner}
      WHERE c."profile_id" IS NULL AND ${owner} IS NOT NULL
        AND (c."title" ~* ${VALVE_PATTERN} OR c."content" ~* ${VALVE_PATTERN}
          OR c."metadata"::text ~* ${VALVE_PATTERN})`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['knowledge_candidates', 'knowledge_entries']) {
      await queryRunner.query(`DROP INDEX "IDX_${table}_profile_id"`)
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN "profile_id"`)
    }
  }
}
