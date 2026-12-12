/**
 * @file 企业工作空间隔离迁移
 * @description 保留原有企业字段，为子表增加归属。业务连接使用可更新视图统一约束查询和写入。单企业旧库按唯一企业承接，其他旧库只沿明确的归属关系回填。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'

// 迁移固定当时的表清单，后续增加业务表时必须一同增加对应的工作空间视图。
const EXISTING: Record<string, string> = {
  intel_collections: 'profile_id',
  video_analyses: 'profile_id',
  video_generations: 'enterprise_profile_id',
  knowledge_entries: 'profile_id',
  knowledge_candidates: 'profile_id',
}

const ADDED: Record<string, string> = {
  video_renders: 'IDX_49b04b8afc9f1511e0a3d5dc07',
  video_reference_images: 'IDX_4f7062b132dca518c55051018d',
  video_publications: 'IDX_5c13822ee52310087ba1f56fa3',
  video_publication_snapshots: 'IDX_66a9d202899358394a1e1504ed',
  video_product_views: 'IDX_f173442d1c51bc573b6abda4db',
  video_clips: 'IDX_e22c1df1cc5f5361b925f5f782',
  intel_topics: 'IDX_aa7e95189dfd7685c9a913d5c3',
  intel_social_videos: 'IDX_b46357c30ace16d3507e44c51d',
  intel_items: 'IDX_2b36a58b2b38c27bc0342326f7',
  knowledge_versions: 'IDX_a39ee4d43197743e00cb536c92',
  intel_audience_personas: 'IDX_1ecd4ea693f3b49ccd083631be',
  video_ratings: 'IDX_171456e9d503e36f30b784d51b',
  assistant_conversations: 'IDX_a78030351b374aabfc25e31429',
  assistant_messages: 'IDX_bfae5498326f19da5daf5691f4',
}

const UNIQUE_KEYS = [
  [
    'video_renders',
    'IDX_video_renders_uploaded_sha256',
    'IDX_video_renders_uploaded_sha256',
    'sha256',
    "WHERE source = 'uploaded'",
  ],
  [
    'video_analyses',
    'IDX_7008b4af1cd0d575741ac6ae60',
    'IDX_9b53acfe5beacf7f53a4bedaf7',
    'social_video_id',
    '',
  ],
  [
    'knowledge_entries',
    'IDX_3bf1b170041371e2db11d32f73',
    'IDX_404beeeacd09fc66d5e1b0560f',
    'source_key',
    '',
  ],
  [
    'knowledge_candidates',
    'IDX_aafb043aa69cf1ae987d7d2e67',
    'IDX_b5a1aeae20faf092905c9b4e44',
    'source_key',
    '',
  ],
  [
    'intel_topics',
    'IDX_0031d9613cba211ea8f08ce7f9',
    'IDX_ca8b4dcfd32f5b052048c3363b',
    'name_key',
    '',
  ],
  [
    'intel_social_videos',
    'IDX_5ce0ac185602449c03e19f7446',
    'IDX_29348bc412ccbe12adb647eb1b',
    'url_key',
    '',
  ],
  [
    'intel_items',
    'IDX_5fadb965dd5480c087ec7ab70d',
    'IDX_2e05e3b087dd633f727e51b8f4',
    'content_hash',
    '',
  ],
  [
    'intel_collections',
    'IDX_7b4f4e75057f5196c5e5de9d7c',
    'IDX_f9b93e8b9be463b710e87299e2',
    'schedule_key',
    '',
  ],
  [
    'intel_audience_personas',
    'IDX_d2b62249acf90a316e1e589d67',
    'IDX_d11b715fbfecdecee1c20b1d87',
    'placement, market, language_key, topic_key, version',
    '',
  ],
] as const

const SCOPE = "NULLIF(current_setting('knowframe.workspace_id', true), '')::uuid"

const OWNERS: Record<string, string> = {
  ...EXISTING,
  ...Object.fromEntries(Object.keys(ADDED).map(t => [t, 'workspace_id'])),
}

// 保持父记录在前，不能靠标题、关键词或最近更新时间猜测归属。
const PARENTS = [
  ['intel_items', 'collection_id', 'intel_collections'],
  ['intel_audience_personas', 'collection_id', 'intel_collections'],
  ['knowledge_versions', 'entry_id', 'knowledge_entries'],
  ['video_clips', 'generation_id', 'video_generations'],
  ['video_product_views', 'generation_id', 'video_generations'],
  ['video_reference_images', 'generation_id', 'video_generations'],
  ['video_renders', 'generation_id', 'video_generations'],
  ['video_ratings', 'render_id', 'video_renders'],
  ['video_publications', 'render_id', 'video_renders'],
  ['video_publication_snapshots', 'publication_id', 'video_publications'],
  ['assistant_messages', 'conversation_id', 'assistant_conversations'],
] as const

export class EnterpriseWorkspaces1797900000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('CREATE SCHEMA kf_workspace')
    await runner.query('LOCK TABLE public.enterprise_profiles IN SHARE ROW EXCLUSIVE MODE')
    for (const [table, index] of Object.entries(ADDED)) {
      await runner.query(`ALTER TABLE public.${table} ADD workspace_id uuid DEFAULT ${SCOPE}`)
      await runner.query(
        `COMMENT ON COLUMN public.${table}.workspace_id IS '企业工作空间 ID，历史归属未确认时为空'`,
      )
      await runner.query(`CREATE INDEX "${index}" ON public.${table} (workspace_id)`)
    }
    await this.backfill(runner)
    for (const [table, before, after, fields, condition] of UNIQUE_KEYS) {
      await runner.query(`DROP INDEX public."${before}"`)
      await runner.query(
        `CREATE UNIQUE INDEX "${after}" ON public.${table} (${OWNERS[table]}, ${fields}) ${condition}`,
      )
    }
    // 创建画像需按域名去重，只有专用的创建上下文能查到其他企业。业务表始终按企业过滤。
    await runner.query(`CREATE VIEW kf_workspace.enterprise_profiles AS
      SELECT * FROM public.enterprise_profiles
      WHERE id = ${SCOPE} OR current_setting('knowframe.creating_workspace', true) = 'on'
      WITH CASCADED CHECK OPTION`)
    for (const [table, owner] of Object.entries(OWNERS)) {
      // 评分 upsert 通过 xmax 区分新建与覆盖，保留这一个只读的系统列。
      const fields = table === 'video_ratings' ? 't.*, t.xmax' : 't.*'
      await runner.query(`CREATE VIEW kf_workspace.${table} AS
        SELECT ${fields} FROM public.${table} t WHERE t.${owner} = ${SCOPE}
        WITH CASCADED CHECK OPTION`)
      await runner.query(`ALTER TABLE public.${table}
        ADD CONSTRAINT fk_${table}_workspace FOREIGN KEY (${owner})
        REFERENCES public.enterprise_profiles(id) ON DELETE RESTRICT NOT VALID`)
    }
    await this.guardLinks(runner)
  }

  private async backfill(runner: QueryRunner): Promise<void> {
    // 仅记录本次补写的既有列，回退时不能抹去原本已有归属的记录。
    await runner.query(
      'CREATE TABLE kf_workspace.backfilled (source_table text NOT NULL, row_id uuid NOT NULL, PRIMARY KEY (source_table, row_id))',
    )
    await runner.query("COMMENT ON COLUMN kf_workspace.backfilled.source_table IS '回填来源表'")
    await runner.query(
      "COMMENT ON COLUMN kf_workspace.backfilled.row_id IS '迁移前企业归属为空的记录'",
    )
    for (const [table, owner] of Object.entries(EXISTING)) {
      await runner.query(`WITH single_owner AS (
          SELECT id FROM public.enterprise_profiles WHERE (SELECT count(*) FROM public.enterprise_profiles) = 1
        ), changed AS (
          UPDATE public.${table} SET ${owner} = single_owner.id FROM single_owner
          WHERE ${owner} IS NULL RETURNING ${table}.id
        ) INSERT INTO kf_workspace.backfilled SELECT '${table}', id FROM changed`)
    }
    await runner.query(`UPDATE public.intel_topics t SET workspace_id = p.id FROM public.enterprise_profiles p
      WHERE t.id = p.topic_id AND NOT EXISTS
      (SELECT 1 FROM public.enterprise_profiles other WHERE other.topic_id = t.id AND p.id <> other.id)`)
    await runner.query(`UPDATE public.intel_social_videos v SET workspace_id = a.profile_id
      FROM public.intel_collections a, public.intel_collections b
      WHERE v.first_collection_id = a.id AND v.last_collection_id = b.id AND a.profile_id = b.profile_id
        AND NOT EXISTS (SELECT 1 FROM public.intel_collections c
          WHERE c.video_ids @> to_jsonb(ARRAY[v.id]) AND c.profile_id IS DISTINCT FROM a.profile_id)`)
    for (const [child, column, parent] of PARENTS) {
      await runner.query(`UPDATE public.${child} c SET workspace_id = p.${OWNERS[parent]}
        FROM public.${parent} p WHERE c.${column} = p.id`)
    }
    for (const table of Object.keys(ADDED)) {
      await runner.query(`UPDATE public.${table} SET workspace_id = (SELECT id FROM public.enterprise_profiles LIMIT 1)
        WHERE workspace_id IS NULL AND (SELECT count(*) FROM public.enterprise_profiles) = 1`)
    }
  }

  private async guardLinks(runner: QueryRunner): Promise<void> {
    // 普通外键只能验证 ID 存在。涉及外部传入 ID 的引用还需要属于相同企业。
    const links = [
      ...PARENTS,
      ['video_generations', 'topic_id', 'intel_topics'],
      ['video_analyses', 'social_video_id', 'intel_social_videos'],
      ['intel_collections', 'topic_id', 'intel_topics'],
      ['knowledge_candidates', 'entry_id', 'knowledge_entries'],
    ] as const
    for (const [child, column, parent] of links) {
      const name = `check_${child}_${column}`
      await runner.query(`CREATE FUNCTION kf_workspace.${name}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.${column} IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM public.${parent} WHERE id = NEW.${column} AND ${OWNERS[parent]} = NEW.${OWNERS[child]}
          ) THEN RAISE EXCEPTION '关联记录不在当前企业工作空间' USING ERRCODE = '23503'; END IF;
          RETURN NEW;
        END $$`)
      await runner.query(`CREATE TRIGGER ${name} BEFORE INSERT OR UPDATE OF ${column}
        ON public.${child} FOR EACH ROW EXECUTE FUNCTION kf_workspace.${name}()`)
    }
  }

  async down(runner: QueryRunner): Promise<void> {
    // 多企业已出现相同业务键时原唯一约束会拒绝回滚，交由事务完整撤销，禁止清理重复业务记录。
    for (const [table, before, after, fields, condition] of UNIQUE_KEYS) {
      await runner.query(`DROP INDEX public."${after}"`)
      await runner.query(
        `CREATE UNIQUE INDEX "${before}" ON public.${table} (${fields}) ${condition}`,
      )
    }
    for (const [table, owner] of Object.entries(EXISTING)) {
      await runner.query(`UPDATE public.${table} SET ${owner} = NULL WHERE id IN
        (SELECT row_id FROM kf_workspace.backfilled WHERE source_table = '${table}')`)
    }
    for (const table of Object.keys(OWNERS)) {
      await runner.query(`ALTER TABLE public.${table} DROP CONSTRAINT fk_${table}_workspace`)
    }
    await runner.query('DROP SCHEMA kf_workspace CASCADE')
    for (const table of Object.keys(ADDED))
      await runner.query(`ALTER TABLE public.${table} DROP COLUMN workspace_id`)
  }
}
