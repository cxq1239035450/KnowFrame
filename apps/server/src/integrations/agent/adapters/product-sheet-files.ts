/**
 * @file 生图任务输出文件读取
 * @description 产品三视图、角色设定图与素材图共用：仅回收当前任务及其 agy 会话生成的图片。写入工作目录的参考图（product、previous-sheet、base-image、reference-N）、其他会话和跨目录链接都不能当作成图。短暂等待文件落盘不会再次提交生图。
 */
import { lstat, readdir, readFile, realpath, stat } from 'fs/promises'
import { homedir } from 'os'
import { extname, isAbsolute, join, relative, resolve } from 'path'
import { setTimeout as sleep } from 'timers/promises'
import { sniffImage } from '@utils/image.util'
import type { ImageAsset } from '../../integration.types'

const DEFAULT_IMAGE_OUTPUT_DIRS = [join(homedir(), '.gemini', 'antigravity-cli', 'brain')]
const MAX_VIEW_IMAGE_BYTES = 20 * 1024 * 1024
const VIEW_IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp']
export const SHEET_FILE_NAME = 'sheet'

function isOutputPath(root: string, path: string): boolean {
  const rel = relative(resolve(root), path)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return false
  const parts = rel.toLowerCase().split(/[\\/]/)
  if (parts.some(part => part.startsWith('.') || part === 'scratch')) return false
  return !/^(product|previous-sheet|base-image|reference-\d+)\.(png|jpe?g|webp)$/.test(
    parts.at(-1) ?? '',
  )
}

/** 会话根和 artifacts 目录均不能是指向其他任务的链接或 Windows 目录联接。 */
async function imageDirectory(path: string): Promise<string | undefined> {
  const info = await lstat(path).catch(() => undefined)
  if (!info?.isDirectory()) return
  return realpath(path).catch(() => undefined)
}

export async function readAllowedImage(
  path: string,
  roots: readonly string[],
): Promise<ImageAsset | undefined> {
  if (!isAbsolute(path)) return
  const candidates = roots.filter(root => isOutputPath(root, path))
  if (!candidates.length) return
  const dirs = await Promise.all(candidates.map(imageDirectory))
  const real = await realpath(path).catch(() => undefined)
  if (!real || !dirs.some(dir => dir && isOutputPath(dir, real))) return
  const info = await stat(real).catch(() => undefined)
  if (!info?.isFile() || info.size === 0 || info.size > MAX_VIEW_IMAGE_BYTES) return
  const bytes = await readFile(real).catch(() => undefined)
  if (!bytes || bytes.length > MAX_VIEW_IMAGE_BYTES) return
  const sniffed = sniffImage(bytes)
  return sniffed ? { bytes, extension: sniffed.extension } : undefined
}

/** 只在会话顶层和已知输出目录寻找未汇报路径的成图，不递归搜索用户上传与系统目录。 */
async function latestSessionImage(sessions: readonly string[]): Promise<ImageAsset | undefined> {
  const candidates: { path: string; mtimeMs: number }[] = []
  for (const session of sessions) {
    if (!(await imageDirectory(session))) continue
    for (const dir of [session, join(session, 'artifacts')]) {
      if (dir !== session && !(await imageDirectory(dir))) continue
      const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
      for (const entry of entries) {
        if (
          !entry.isFile() ||
          !VIEW_IMAGE_EXTENSIONS.includes(extname(entry.name).slice(1).toLowerCase())
        )
          continue
        const path = join(dir, entry.name)
        const info = await stat(path).catch(() => undefined)
        if (info) candidates.push({ path, mtimeMs: info.mtimeMs })
      }
    }
  }
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs)
  for (const { path } of candidates) {
    const image = await readAllowedImage(path, sessions)
    if (image) return image
  }
  return undefined
}

export async function readProductSheet(
  workDir: string,
  reported: string | null | undefined,
  conversationId?: string,
  roots: readonly string[] = DEFAULT_IMAGE_OUTPUT_DIRS,
): Promise<ImageAsset | undefined> {
  const sessions =
    conversationId && /^[A-Za-z0-9_-]+$/.test(conversationId)
      ? roots.map(root => join(root, conversationId))
      : []
  const files = VIEW_IMAGE_EXTENSIONS.map(ext => join(workDir, `${SHEET_FILE_NAME}.${ext}`))
  if (reported) files.push(reported)
  // CLI 结束与图片写出并非原子操作。只重查已授权路径，不扩大到相邻会话。
  for (const delay of sessions.length ? [0, 100, 300] : [0]) {
    if (delay) await sleep(delay)
    const verified = (
      await Promise.all(sessions.map(async dir => ((await imageDirectory(dir)) ? dir : undefined)))
    ).filter((dir): dir is string => !!dir)
    for (const file of files) {
      const image = await readAllowedImage(file, [workDir, ...verified])
      if (image) return image
    }
    const recovered = await latestSessionImage(verified)
    if (recovered) return recovered
  }
  return undefined
}
