/**
 * @file 行业采集配置名称查询
 * @description 按 id 批量读取行业采集配置的名称，供采集批次、爆款内容与用户画像的对外结构展示所属配置；配置缺失或未关联时名称为 null，不让列表因单条脏数据失败。
 */
import { In, type Repository } from 'typeorm'
import type { IntelTopicEntity } from '../entities/intel-topic.entity'

export type TopicNames = ReadonlyMap<string, string>

export async function loadTopicNames(
  repository: Repository<IntelTopicEntity>,
  ids: ReadonlyArray<string | null>,
): Promise<TopicNames> {
  const unique = [...new Set(ids.filter((id): id is string => id !== null))]
  if (unique.length === 0) return new Map()
  const topics = await repository.find({
    where: { id: In(unique) },
    select: { id: true, name: true },
  })
  return new Map(topics.map(topic => [topic.id, topic.name]))
}

export function topicNameOf(names: TopicNames, id: string | null): string | null {
  return id === null ? null : (names.get(id) ?? null)
}
