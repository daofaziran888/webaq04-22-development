import type { EntryRow } from '@/data/types'

/**
 * 巡线报告导出交付领域规则。
 *
 * 一份「导出交付」必须独立核对三件事：
 * 1. 刊期（report['刊期']，缺失时由巡线日期推算）；
 * 2. 区段（report['区段编号']）；
 * 3. 签出版本（report['签出版本']，回退到「生效版本」）。
 *
 * 交付凭据与清单只绑定唯一一个报告版本（单个 report id），
 * 因此甲乙两版即使并发确认，也不可能被拼进同一份交付件。
 */

export const VERSION_JIA = '甲'
export const VERSION_YI = '乙'
export const VERSION_ORIGINAL = '正本'

export type VersionKey = '甲' | '乙' | '正本' | string

export interface CheckoutPhysical {
  archiveNo: string
  location: string
  cabinet: string
  box: string
}

export interface CheckoutRecord {
  checkoutNo: string
  reportId: number
  seriesCode: string
  issue: string
  section: string
  version: VersionKey
  versionLabel: string
  holder: string
  checkedOutAt: string
  state: '已签出' | '已查验' | '已归档'
  guarantee: string
  active: boolean
  source: 'seed' | 'ui'
  physical?: CheckoutPhysical
  refetchCount?: number
}

export type DeliveryKind = 'initial' | 'refetch' | 'new-checkout'

export interface DeliveryRecord {
  deliveryNo: string
  checkoutNo: string
  reportId: number
  seriesCode: string
  issue: string
  section: string
  version: VersionKey
  versionLabel: string
  kind: DeliveryKind
  createdAt: string
  filename: string
  content: string
  hash: string
  refetchCount: number
}

export interface ArchiveTodo {
  todoNo: string
  archiveNo: string
  reportId: number
  seriesCode: string
  issue: string
  section: string
  version: VersionKey
  versionLabel: string
  title: string
  state: '待归档' | '已归档'
  reason: string
  checkoutNo?: string
  createdAt: string
  source: 'seed' | 'ui'
}

export interface SeriesSupersession {
  seriesCode: string
  oldReportId: number
  oldVersion: VersionKey
  newReportId: number
  newVersion: VersionKey
  replacedAt: string
}

export interface TripleCheck {
  issue: { expected: string; actual: string; ok: boolean }
  section: { expected: string; actual: string; ok: boolean }
  version: { expected: string; actual: string; ok: boolean }
  ok: boolean
  mismatches: string[]
}

export function versionLabelOf(row: EntryRow): string {
  const explicit = String(row['签出版本'] ?? '').trim()
  if (explicit) return explicit
  return String(row['生效版本'] ?? '').trim() || '正本'
}

export function versionKeyOf(label: string): VersionKey {
  if (label.includes('甲')) return VERSION_JIA
  if (label.includes('乙')) return VERSION_YI
  if (label.includes('丙')) return '丙'
  return VERSION_ORIGINAL
}

export function versionLetter(version: VersionKey | string): string {
  const key = versionKeyOf(String(version))
  if (key === VERSION_JIA) return 'A'
  if (key === VERSION_YI) return 'B'
  if (key === '丙') return 'C'
  return 'Z'
}

export function sectionCompact(section: string): string {
  return String(section ?? '').replace(/[^0-9A-Za-z]/g, '')
}

export function dateCompact(dateText: string): string {
  return String(dateText ?? '').replace(/[^0-9]/g, '').slice(0, 8) || '00000000'
}

export function todayCompact(now: Date = new Date()): string {
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate(),
  ).padStart(2, '0')}`
}

export function nowIso(now: Date = new Date()): string {
  // 固定为 +08:00 的本地时间串，便于交付凭据阅读与稳定排序。
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours(),
  )}:${pad(now.getMinutes())}:${pad(now.getSeconds())}+08:00`
}

/**
 * 确切档号规则：DA-<年份>-<区段紧凑码>-<版本字母>-<顺序号>
 * 例：R-7 乙版 → DA-2026-R7-B-0001；FT-7 甲版 → DA-2026-FT7-A-0001。
 * 同一报告版本重复触发替代/生成时幂等返回同一档号。
 */
export function archiveNoFor(row: EntryRow, sequence = 1): string {
  const year = String(row['巡线日期'] ?? '').slice(0, 4) || String(new Date().getFullYear())
  const section = sectionCompact(String(row['区段编号'] ?? '')) || 'SEC'
  const letter = versionLetter(versionLabelOf(row))
  return `DA-${year}-${section}-${letter}-${String(sequence).padStart(4, '0')}`
}

/** 签出号规则：QC-<区段紧凑码>-<版本字母>-<日期>-<顺序号>。 */
export function checkoutNoFor(
  row: EntryRow,
  sequence: number,
  now: Date = new Date(),
): string {
  const section = sectionCompact(String(row['区段编号'] ?? '')) || 'SEC'
  const letter = versionLetter(versionLabelOf(row))
  return `QC-${section}-${letter}-${todayCompact(now)}-${String(sequence).padStart(3, '0')}`
}

/** 交付号规则：DLV-<区段紧凑码>-<版本字母>-<日期>-<顺序号>。 */
export function deliveryNoFor(
  row: EntryRow,
  sequence: number,
  now: Date = new Date(),
): string {
  const section = sectionCompact(String(row['区段编号'] ?? '')) || 'SEC'
  const letter = versionLetter(versionLabelOf(row))
  return `DLV-${section}-${letter}-${todayCompact(now)}-${String(sequence).padStart(3, '0')}`
}

function cell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+@-]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

/** cyrb53 确定性哈希，用于交付件内容校验码（同内容必得同码）。 */
export function stableHash(text: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  const value = (BigInt(h2 >>> 0) * BigInt(4294967296) + BigInt(h1 >>> 0))
  return value.toString(16).padStart(16, '0').toUpperCase()
}

export interface TripleRequest {
  date: string
  section: string
  version?: string
  issue?: string
}

/**
 * 独立核对：用交付请求里指定的日期/区段/版本（及可选刊期）去比对报告行，
 * 任何一项不一致都返回 mismatches，交付生成必须以 ok=true 为前提。
 */
export function verifyTriple(request: TripleRequest, row: EntryRow): TripleCheck {
  const actualIssue = String(row['刊期'] ?? '').trim() || issuePeriodFallback(row)
  const actualSection = String(row['区段编号'] ?? '').trim()
  const actualVersion = versionLabelOf(row)
  const expectedVersion = request.version?.trim() || actualVersion

  const issueOk = !request.issue?.trim() || request.issue.trim() === actualIssue
  const dateOk = !request.date?.trim() || String(row['巡线日期'] ?? '').trim() === request.date.trim()
  const sectionOk =
    !request.section?.trim() || actualSection.includes(request.section.trim())
  const versionOk =
    !request.version?.trim() ||
    actualVersion === expectedVersion ||
    versionKeyOf(actualVersion) === versionKeyOf(expectedVersion)

  const mismatches: string[] = []
  if (!dateOk) mismatches.push(`巡线日期不符：指定 ${request.date}，报告为 ${row['巡线日期'] ?? '—'}`)
  if (!issueOk) mismatches.push(`刊期不符：指定 ${request.issue}，报告为 ${actualIssue}`)
  if (!sectionOk) mismatches.push(`区段不符：指定 ${request.section}，报告为 ${actualSection}`)
  if (!versionOk) mismatches.push(`签出版本不符：指定 ${expectedVersion}，报告为 ${actualVersion}`)

  return {
    issue: { expected: request.issue?.trim() || actualIssue, actual: actualIssue, ok: issueOk },
    section: { expected: request.section?.trim() || actualSection, actual: actualSection, ok: sectionOk },
    version: { expected: expectedVersion, actual: actualVersion, ok: versionOk },
    ok: mismatches.length === 0,
    mismatches,
  }
}

function issuePeriodFallback(row: EntryRow): string {
  const dateText = String(row['巡线日期'] ?? '')
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText)
  if (!match) return '—'
  const year = Number(match[1])
  const date = new Date(year, Number(match[2]) - 1, Number(match[3]))
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNum = (target.getUTCDay() + 6) % 7
  target.setUTCDate(target.getUTCDate() - dayNum + 3)
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4))
  const week =
    1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * 24 * 60 * 60 * 1000))
  return `${year}年第${String(week).padStart(2, '0')}期`
}

const MANIFEST_FIELDS = [
  'id',
  '巡线日期',
  '区段编号',
  '发现问题',
  '刊期',
  '登记编号',
  '负责人',
  '生效版本',
  '签出版本',
  '附注',
  '当前状态',
]

function manifestLine(row: EntryRow): string {
  return [
    cell(row.id),
    ...MANIFEST_FIELDS.slice(1, -1).map((field) => cell(row[field] ?? '')),
    cell(row.status),
  ].join(',')
}

export interface ArtifactInput {
  deliveryNo: string
  checkoutNo: string
  row: EntryRow
  createdAt: string
  guarantee?: string
}

/**
 * 生成单版本交付凭据（CSV 文本）。清单部分有且仅有绑定的那一行，
 * 从结构上杜绝甲乙混单。
 */
export function buildDeliveryArtifact(input: ArtifactInput): {
  filename: string
  content: string
  hash: string
} {
  const { deliveryNo, checkoutNo, row, createdAt } = input
  const issue = String(row['刊期'] ?? '').trim() || issuePeriodFallback(row)
  const section = String(row['区段编号'] ?? '')
  const versionLabel = versionLabelOf(row)
  const canonicalManifest = [MANIFEST_FIELDS.map(cell).join(','), manifestLine(row)].join('\n')
  const hash = stableHash(
    [deliveryNo, checkoutNo, String(row.id), issue, section, versionLabel, createdAt, canonicalManifest].join('|'),
  )

  const metadata: Array<[string, string]> = [
    ['交付号', deliveryNo],
    ['签出号', checkoutNo],
    ['刊期', issue],
    ['指定区段', section],
    ['签出版本', versionLabel],
    ['报告ID', String(row.id)],
    ['登记编号', String(row['登记编号'] ?? '')],
    ['签出保障', input.guarantee ?? '凭签出号查验实物，原件受控、复制留痕'],
    ['生成时间', createdAt],
    ['内容校验码', hash],
    ['交付说明', '本交付件仅包含上述签出版本对应的单份巡线报告清单；资料归档凭签出号查验实物。'],
  ]

  const lines: string[] = ['巡线报告导出交付凭据']
  for (const [key, value] of metadata) lines.push(`${key},${value}`)
  lines.push('')
  lines.push('巡线报告清单（单版本）')
  lines.push(canonicalManifest)
  const content = `﻿${lines.join('\n')}\n`
  const filename = `巡线报告交付凭据-${deliveryNo}.csv`
  return { filename, content, hash }
}

/** 从一组候选行中按日期/区段/版本定位唯一报告；无法唯一时给出原因。 */
export function locateDeliveryRow(
  rows: EntryRow[],
  request: TripleRequest,
): { ok: true; row: EntryRow; check: TripleCheck } | { ok: false; message: string; candidates: EntryRow[] } {
  const candidates = rows.filter((row) => verifyTriple(request, row).ok)
  if (candidates.length === 1) {
    return { ok: true, row: candidates[0], check: verifyTriple(request, candidates[0]) }
  }
  if (candidates.length === 0) {
    return {
      ok: false,
      message: '没有同时匹配指定日期、区段与签出版本的报告，请核对三项条件',
      candidates: [],
    }
  }
  return {
    ok: false,
    message: `匹配到 ${candidates.length} 个版本，请明确选择签出版本（甲版/乙版）后再生成交付`,
    candidates,
  }
}
