/**
 * @file 视频分析标记模拟下载的样例视频
 * @description video_analyses 新增 media_simulated 列，标记视频文件是 mock 下载适配器返回的内置样例视频（与链接内容无关）；切换到真实下载后，这类记录重新分析时会重新下载。已有记录按 mock 样例视频的 sha256 回填。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

/** mock 下载适配器内置样例视频（mock-video.fixture.ts）的 sha256 */
export const MOCK_VIDEO_SHA256 = '98ca60b20650eacb03f83d14576dacd067a03c88d28cda600756df6b0ce12ef8'

export class VideoAnalysisMediaSimulated1796723500000 implements MigrationInterface {
  name = 'VideoAnalysisMediaSimulated1796723500000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "video_analyses" ADD "media_simulated" boolean NOT NULL DEFAULT false`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_analyses"."media_simulated" IS '视频文件是否为模拟下载的样例视频（与链接内容无关）'`,
    )
    await queryRunner.query(
      `UPDATE "video_analyses" SET "media_simulated" = true WHERE "origin" <> 'upload' AND "sha256" = $1`,
      [MOCK_VIDEO_SHA256],
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "video_analyses" DROP COLUMN "media_simulated"`)
  }
}
