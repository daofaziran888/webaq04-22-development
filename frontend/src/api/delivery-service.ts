/**
 * 巡线报告导出交付 —— 本地交付台账服务。
 *
 * 三份台账都持久化在 localStorage，多个浏览器页面（Playwright 多页 / 多标签）
 * 同源共享：
 * - checkouts       签出记录（签出号是资料归档查验实物的凭据）；
 * - deliveries      交付件台账（每次导出交付的交付号、内容哈希与完整原件）；
 * - archive-todos   归档待办（乙版替代甲版后生成确切档号的待办）；
 * - supersessions   版本替代关系（只记录关系，绝不改写已签出的甲版记录）。
 */

import { listRows, updateRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import {
  archiveNoFor,
  buildDeliveryArtifact,
  checkoutNoFor,
  deliveryNoFor,
  nowIso,
  versionKeyOf,
  versionLabelOf,
  type ArchiveTodo,
  type CheckoutRecord,
  type DeliveryKind,
  type DeliveryRecord,
  type SeriesSupersession,
} from '@/domain/report-delivery'

const KEYS = {
  checkouts: 'fiber-patrol-desk:report-checkouts',
  deliveries: 'fiber-patrol-desk:report-deliveries',
  todos: 'fiber-patrol-desk:archive-todos',
  supersessions: 'fiber-patrol-desk:series-supersessions',
  seeded: 'fiber-patrol-desk:delivery-ledger-seeded-v1',
}

const CHANGE_EVENT = 'fiber-ledger-changed'

function hasStorage(): boolean {
  return typeof window !== 'undefined' && !!window.localStorage
}

function readList<T>(key: string): T[] {
  if (!hasStorage()) return []
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T[]) : []
  } catch {
    return []
  }
}

function writeList<T>(key: string, value: T[]): void {
  if (!hasStorage()) return
  window.localStorage.setItem(key, JSON.stringify(value))
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { key } }))
  }
}

export function onLedgerChange(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const listener = () => handler()
  window.addEventListener(CHANGE_EVENT, listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener)
    window.removeEventListener('storage', listener)
  }
}

// ------------------------------------------------------------
// 播种：R-7 甲版在场景开始前就已经签出并下载过原始交付件。
// ------------------------------------------------------------

const SEED_A_CHECKOUT_NO = 'QC-R7-A-20261203-001'
const SEED_A_DELIVERY_NO = 'DLV-R7-A-20261203-001'

function findReportRow(id: number): EntryRow | undefined {
  return listRows('report').find((row) => Number(row.id) === id)
}

export function ensureLedgerSeed(): void {
  if (!hasStorage()) return
  if (window.localStorage.getItem(KEYS.seeded) === '1') return

  const rowA = findReportRow(59)
  const seededAt = '2026-12-03T09:30:00+08:00'
  const checkoutA: CheckoutRecord = {
    checkoutNo: SEED_A_CHECKOUT_NO,
    reportId: 59,
    seriesCode: 'R-7',
    issue: rowA ? String(rowA['刊期'] ?? '2026年第49期') : '2026年第49期',
    section: 'R-7',
    version: '甲',
    versionLabel: '甲版',
    holder: '资料归档工作台·档案员',
    checkedOutAt: seededAt,
    state: '已签出',
    guarantee: '签出保障：凭签出号查验实物，原件受控离柜须登记，交付清单与签出版本一致。',
    active: true,
    source: 'seed',
    physical: {
      archiveNo: 'DA-2026-R7-A-0001',
      location: '资料归档室 3 号柜 · R-7 甲版盒',
      cabinet: '3号柜',
      box: 'R7-A-01',
    },
    refetchCount: 0,
  }

  let deliveryA: DeliveryRecord | null = null
  if (rowA) {
    const artifact = buildDeliveryArtifact({
      deliveryNo: SEED_A_DELIVERY_NO,
      checkoutNo: SEED_A_CHECKOUT_NO,
      row: rowA,
      createdAt: '2026-12-03T09:31:00+08:00',
      guarantee: checkoutA.guarantee,
    })
    deliveryA = {
      deliveryNo: SEED_A_DELIVERY_NO,
      checkoutNo: SEED_A_CHECKOUT_NO,
      reportId: 59,
      seriesCode: 'R-7',
      issue: checkoutA.issue,
      section: 'R-7',
      version: '甲',
      versionLabel: '甲版',
      kind: 'initial',
      createdAt: '2026-12-03T09:31:00+08:00',
      filename: artifact.filename,
      content: artifact.content,
      hash: artifact.hash,
      refetchCount: 0,
    }
  }

  writeList(KEYS.checkouts, [checkoutA])
  writeList(KEYS.deliveries, deliveryA ? [deliveryA] : [])
  writeList(KEYS.todos, [])
  writeList(KEYS.supersessions, [])
  window.localStorage.setItem(KEYS.seeded, '1')
}

export function resetDeliveryLedger(): void {
  if (!hasStorage()) return
  window.localStorage.removeItem(KEYS.checkouts)
  window.localStorage.removeItem(KEYS.deliveries)
  window.localStorage.removeItem(KEYS.todos)
  window.localStorage.removeItem(KEYS.supersessions)
  window.localStorage.removeItem(KEYS.seeded)
  ensureLedgerSeed()
}

// ------------------------------------------------------------
// 查询
// ------------------------------------------------------------

export function getCheckouts(): CheckoutRecord[] {
  ensureLedgerSeed()
  return readList<CheckoutRecord>(KEYS.checkouts).sort((a, b) =>
    a.checkedOutAt < b.checkedOutAt ? 1 : -1,
  )
}

export function getDeliveries(): DeliveryRecord[] {
  ensureLedgerSeed()
  return readList<DeliveryRecord>(KEYS.deliveries).sort((a, b) =>
    a.createdAt < b.createdAt ? 1 : -1,
  )
}

export function getArchiveTodos(): ArchiveTodo[] {
  ensureLedgerSeed()
  return readList<ArchiveTodo>(KEYS.todos).sort((a, b) =>
    a.createdAt < b.createdAt ? 1 : -1,
  )
}

export function getSupersessions(): SeriesSupersession[] {
  ensureLedgerSeed()
  return readList<SeriesSupersession>(KEYS.supersessions)
}

export function getCheckoutByNo(checkoutNo: string): CheckoutRecord | undefined {
  const normalized = checkoutNo.trim().replace(/\s+/g, '').toUpperCase()
  return getCheckouts().find((item) => {
    const candidate = item.checkoutNo.replace(/\s+/g, '').toUpperCase()
    return candidate === normalized
  })
}

export function getCheckoutForReport(reportId: number): CheckoutRecord | undefined {
  return getCheckouts().find((item) => Number(item.reportId) === Number(reportId) && item.active)
}

export function getDeliveriesForReport(reportId: number): DeliveryRecord[] {
  return getDeliveries().filter((item) => Number(item.reportId) === Number(reportId))
}

export function getTodoForReport(reportId: number): ArchiveTodo | undefined {
  return getArchiveTodos().find((item) => Number(item.reportId) === Number(reportId))
}

// ------------------------------------------------------------
// 浏览器下载
// ------------------------------------------------------------

export function triggerDownload(filename: string, content: string, mime = 'text/csv;charset=utf-8'): void {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL?.createObjectURL !== 'function') {
    // 非浏览器环境（如 jsdom 单测）无法触发真实下载；交付台账与原件内容已先行落盘。
    return
  }
  try {
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  } catch {
    // 下载触发失败不应影响交付台账的生成与核查。
  }
}

export function downloadDelivery(record: DeliveryRecord): void {
  triggerDownload(record.filename, record.content)
}

// ------------------------------------------------------------
// 签出
// ------------------------------------------------------------

function trailingSeq(no: string): number {
  const match = /-(\d{3})$/.exec(no)
  return match ? Number(match[1]) : 0
}

function nextSequence(prefixNumbers: string[]): number {
  return prefixNumbers.reduce((max, no) => Math.max(max, trailingSeq(no)), 0) + 1
}

function versionLetterOfLabel(label: string): string {
  const key = versionKeyOf(label)
  return key === '甲' ? 'A' : key === '乙' ? 'B' : key === '丙' ? 'C' : 'Z'
}

/** 为报告版本办理签出；已有有效签出时原样返回（兼容既有签出的甲版）。 */
export function ensureCheckout(
  row: EntryRow,
  holder = '巡线报告工作台·巡线员',
): { checkout: CheckoutRecord; created: boolean } {
  ensureLedgerSeed()
  const existing = getCheckoutForReport(Number(row.id))
  if (existing) return { checkout: existing, created: false }

  const all = readList<CheckoutRecord>(KEYS.checkouts)
  const label = versionLabelOf(row)
  const prefix = `QC-${String(row['区段编号'] ?? '').replace(/[^0-9A-Za-z]/g, '')}-${versionLetterOfLabel(label)}-`
  const seq = nextSequence(all.map((item) => item.checkoutNo).filter((no) => no.startsWith(prefix)))
  const checkoutNo = checkoutNoFor(row, seq)
  const checkout: CheckoutRecord = {
    checkoutNo,
    reportId: Number(row.id),
    seriesCode: String(row['区段编号'] ?? ''),
    issue: String(row['刊期'] ?? '').trim() || '',
    section: String(row['区段编号'] ?? ''),
    version: versionKeyOf(label),
    versionLabel: label,
    holder,
    checkedOutAt: nowIso(),
    state: '已签出',
    guarantee: '签出保障：凭签出号查验实物，原件受控、交付件与签出版本一致。',
    active: true,
    source: 'ui',
    refetchCount: 0,
  }
  writeList(KEYS.checkouts, [...all, checkout])
  return { checkout, created: true }
}

/** 为同一报告版本另签出一份新资料（新签出号、新交付件）。 */
export function createNewCheckout(row: EntryRow): CheckoutRecord {
  ensureLedgerSeed()
  const all = readList<CheckoutRecord>(KEYS.checkouts)
  const label = versionLabelOf(row)
  // 同区段同版本当天可能已有签出，顺序号在该版本前缀内递增。
  const prefix = `QC-${String(row['区段编号'] ?? '').replace(/[^0-9A-Za-z]/g, '')}-${versionLetterOfLabel(label)}-`
  const seq = nextSequence(all.map((item) => item.checkoutNo).filter((no) => no.startsWith(prefix)))
  const checkoutNo = checkoutNoFor(row, seq)
  const checkout: CheckoutRecord = {
    checkoutNo,
    reportId: Number(row.id),
    seriesCode: String(row['区段编号'] ?? ''),
    issue: String(row['刊期'] ?? '').trim() || '',
    section: String(row['区段编号'] ?? ''),
    version: versionKeyOf(label),
    versionLabel: label,
    holder: '巡线报告工作台·巡线员',
    checkedOutAt: nowIso(),
    state: '已签出',
    guarantee: '新签出资料：独立签出号与独立交付凭据，不覆盖既有签出。',
    active: true,
    source: 'ui',
    refetchCount: 0,
  }
  writeList(KEYS.checkouts, [...all, checkout])
  return checkout
}

// ------------------------------------------------------------
// 交付件
// ------------------------------------------------------------

function createDeliveryRecord(
  row: EntryRow,
  checkout: CheckoutRecord,
  kind: DeliveryKind,
): DeliveryRecord {
  const all = readList<DeliveryRecord>(KEYS.deliveries)
  const letter = checkout.version === '甲' ? 'A' : checkout.version === '乙' ? 'B' : 'Z'
  const prefix = `DLV-${checkout.seriesCode.replace(/[^0-9A-Za-z]/g, '')}-${letter}-`
  const seq = nextSequence(all.map((item) => item.deliveryNo).filter((no) => no.startsWith(prefix)))
  const deliveryNo = deliveryNoFor(row, seq)
  const createdAt = nowIso()
  const artifact = buildDeliveryArtifact({
    deliveryNo,
    checkoutNo: checkout.checkoutNo,
    row,
    createdAt,
    guarantee: checkout.guarantee,
  })
  const record: DeliveryRecord = {
    deliveryNo,
    checkoutNo: checkout.checkoutNo,
    reportId: Number(row.id),
    seriesCode: checkout.seriesCode,
    issue: checkout.issue,
    section: checkout.section,
    version: checkout.version,
    versionLabel: checkout.versionLabel,
    kind,
    createdAt,
    filename: `巡线报告交付凭据-${deliveryNo}.csv`,
    content: artifact.content,
    hash: artifact.hash,
    refetchCount: 0,
  }
  writeList(KEYS.deliveries, [...all, record])
  return record
}

export interface ReportDeliveryResult {
  checkout: CheckoutRecord
  delivery: DeliveryRecord
  mode: 'initial' | 'refetch' | 'new-checkout'
  message: string
}

/**
 * 导出所选报告版本的交付件。
 * - auto：复用该版本既有签出与原始交付件；若原始交付件已存在，本次是「重新取原交付件」
 *   （同一交付号、同一内容哈希），否则首次生成；
 * - new：另签出一份新资料并生成新交付件（新签出号、新交付号）。
 */
export function exportReportDelivery(row: EntryRow, mode: 'auto' | 'new' = 'auto'): ReportDeliveryResult {
  ensureLedgerSeed()
  if (mode === 'new') {
    const checkout = createNewCheckout(row)
    const delivery = createDeliveryRecord(row, checkout, 'new-checkout')
    downloadDelivery(delivery)
    return {
      checkout,
      delivery,
      mode: 'new-checkout',
      message: `已签出一份新资料：签出号 ${checkout.checkoutNo}，新交付号 ${delivery.deliveryNo}`,
    }
  }

  const ensured = ensureCheckout(row)
  const checkout = ensured.checkout
  const existing = getDeliveries().find((item) => item.checkoutNo === checkout.checkoutNo && item.kind === 'initial')
  if (existing) {
    // 重新取原交付件：原件内容不变，仅累加取件计数。
    const all = readList<DeliveryRecord>(KEYS.deliveries)
    const index = all.findIndex((item) => item.deliveryNo === existing.deliveryNo)
    if (index >= 0) {
      all[index] = { ...all[index], refetchCount: (all[index].refetchCount ?? 0) + 1 }
      writeList(KEYS.deliveries, all)
    }
    const refetched = { ...existing, refetchCount: (existing.refetchCount ?? 0) + 1 }
    downloadDelivery(refetched)
    return {
      checkout,
      delivery: refetched,
      mode: 'refetch',
      message: `已重新获取原交付件 ${existing.deliveryNo}：签出号 ${checkout.checkoutNo}，内容校验码 ${existing.hash} 与首次交付一致`,
    }
  }

  const delivery = createDeliveryRecord(row, checkout, 'initial')
  downloadDelivery(delivery)
  return {
    checkout,
    delivery,
    mode: 'initial',
    message: `已生成首份导出交付：交付号 ${delivery.deliveryNo}，签出号 ${checkout.checkoutNo}`,
  }
}

/** 从交付记录列表重新下载某一份历史交付件（辨认其为原交付件的再取）。 */
export function redownloadDelivery(deliveryId: string): DeliveryRecord | undefined {
  const record = getDeliveries().find((item) => item.deliveryNo === deliveryId)
  if (!record) return undefined
  const all = readList<DeliveryRecord>(KEYS.deliveries)
  const index = all.findIndex((item) => item.deliveryNo === deliveryId)
  if (index >= 0) {
    all[index] = { ...all[index], refetchCount: (all[index].refetchCount ?? 0) + 1 }
    writeList(KEYS.deliveries, all)
  }
  const bumped = { ...record, refetchCount: (record.refetchCount ?? 0) + 1 }
  downloadDelivery(bumped)
  return bumped
}

// ------------------------------------------------------------
// 归档核查：凭签出号查验实物
// ------------------------------------------------------------

export interface PhysicalVerification {
  ok: boolean
  message: string
  checkout?: CheckoutRecord
  row?: EntryRow
}

export function verifyPhysicalByCheckoutNo(checkoutNo: string): PhysicalVerification {
  const checkout = getCheckoutByNo(checkoutNo)
  if (!checkout) {
    return { ok: false, message: `未查到签出号「${checkoutNo}」对应的签出实物，请核对签出号后重试` }
  }
  const row = findReportRow(checkout.reportId)
  return {
    ok: true,
    checkout,
    row,
    message: `查验通过：签出号 ${checkout.checkoutNo} 对应${checkout.versionLabel}巡线报告实物`,
  }
}

// ------------------------------------------------------------
// 乙版确认并替代甲版 → 生成确切档号的归档待办
// ------------------------------------------------------------

export interface ReplaceResult {
  ok: boolean
  message: string
  archiveNo: string
  todo: ArchiveTodo
  checkoutB: CheckoutRecord
  oldARow: EntryRow | undefined
  superseded: SeriesSupersession
}

/**
 * 确认乙版并替代同区段甲版。
 * 关键不变量：
 * - 甲版报告行（id=59）与其签出记录原样保留，绝不被更新成乙；
 * - 乙版另立签出与归档待办，档号确切且幂等；
 * - 替代关系只写入 supersessions 台账。
 */
export function confirmAndReplaceVersion(newReportId: number): ReplaceResult {
  ensureLedgerSeed()
  const rows = listRows('report')
  const newRow = rows.find((row) => Number(row.id) === Number(newReportId))
  if (!newRow) throw new Error(`没有找到编号为 ${newReportId} 的巡线报告`)

  const seriesCode = String(newRow['区段编号'] ?? '')
  const newLabel = versionLabelOf(newRow)
  const newKey = versionKeyOf(newLabel)
  if (newKey !== '乙') {
    throw new Error('替代动作仅适用于乙版（修订版）报告')
  }

  const oldRow = rows.find(
    (row) =>
      String(row['区段编号'] ?? '') === seriesCode &&
      versionKeyOf(versionLabelOf(row)) === '甲' &&
      Number(row.id) !== Number(newReportId),
  )

  // 1) 乙版状态落为已确认（通过跨页安全的 RMW）。
  updateRows('report', (current) =>
    current.map((row) =>
      Number(row.id) === Number(newReportId)
        ? { ...row, status: '已确认', pending: false, abnormal: false }
        : row,
    ),
  )
  const confirmedRow = listRows('report').find((row) => Number(row.id) === Number(newReportId)) ?? newRow

  // 2) 乙版签出（幂等）。
  const { checkout: checkoutB } = ensureCheckout(confirmedRow, '资料归档工作台·档案员')

  // 3) 替代关系（幂等 upsert）。
  const supersessions = readList<SeriesSupersession>(KEYS.supersessions)
  const relation: SeriesSupersession = {
    seriesCode,
    oldReportId: oldRow ? Number(oldRow.id) : -1,
    oldVersion: '甲',
    newReportId: Number(newReportId),
    newVersion: '乙',
    replacedAt: nowIso(),
  }
  const nextRelations = [
    ...supersessions.filter((item) => !(item.seriesCode === seriesCode && item.newReportId === Number(newReportId))),
    relation,
  ]
  writeList(KEYS.supersessions, nextRelations)

  // 4) 确切档号 + 归档待办（幂等：同一乙版只生成一条）。
  const existingTodo = getTodoForReport(Number(newReportId))
  const archiveNo = archiveNoFor(confirmedRow, 1)
  let todo: ArchiveTodo
  if (existingTodo) {
    todo = { ...existingTodo, archiveNo }
  } else {
    todo = {
      todoNo: `TODO-${archiveNo.replace(/[^0-9A-Za-z]/g, '')}`,
      archiveNo,
      reportId: Number(newReportId),
      seriesCode,
      issue: String(confirmedRow['刊期'] ?? ''),
      section: seriesCode,
      version: '乙',
      versionLabel: '乙版',
      title: `${seriesCode} 巡线报告乙版（替代甲版）归档`,
      state: '待归档',
      reason: '乙版已确认并替代已签出的甲版，准备发布，需另立档号归档',
      checkoutNo: checkoutB.checkoutNo,
      createdAt: nowIso(),
      source: 'ui',
    }
    writeList(KEYS.todos, [todo, ...readList<ArchiveTodo>(KEYS.todos)])
  }

  // 5) 同步在「资料归档」模块登记一条档案记录，档案编号即确切档号，
  //    使资料归档工作台与通用归档列表都能查到这条待办。
  const archiveRows = listRows('archive')
  if (!archiveRows.some((row) => String(row['档案编号']) === archiveNo)) {
    const archiveId = Math.max(0, ...archiveRows.map((row) => Number(row.id) || 0)) + 1
    const archiveEntry: EntryRow = {
      id: archiveId,
      status: '待确认',
      pending: true,
      abnormal: false,
      档案编号: archiveNo,
      归档日期: String(confirmedRow['巡线日期'] ?? new Date().toISOString().slice(0, 10)),
      档案类型: `巡线报告·${seriesCode}乙版（替代甲版）`,
      登记编号: archiveNo,
      负责人: '资料归档工作台·档案员',
      生效版本: '乙版',
      附注: `对应乙版签出号 ${checkoutB.checkoutNo}；甲版签出号 ${
        oldRow ? getCheckoutForReport(Number(oldRow.id))?.checkoutNo ?? SEED_A_CHECKOUT_NO : '—'
      } 保留查验，不更新为乙版`,
    }
    updateRows('archive', (current) => [...current, archiveEntry])
  }

  return {
    ok: true,
    message: `乙版已确认并替代甲版；已为准备发布的乙版生成归档待办，确切档号 ${archiveNo}`,
    archiveNo,
    todo,
    checkoutB,
    oldARow: oldRow ? listRows('report').find((row) => Number(row.id) === Number(oldRow.id)) : undefined,
    superseded: relation,
  }
}

/** 归档待办办理归档（工作台按钮）：待办置为已归档，对应档案行置为已确认。 */
export function completeArchiveTodo(todoReportId: number): ArchiveTodo | undefined {
  const todos = readList<ArchiveTodo>(KEYS.todos)
  const index = todos.findIndex((item) => Number(item.reportId) === Number(todoReportId))
  if (index < 0) return undefined
  todos[index] = { ...todos[index], state: '已归档' }
  writeList(KEYS.todos, todos)
  const todo = todos[index]
  updateRows('archive', (current) =>
    current.map((row) =>
      String(row['档案编号']) === todo.archiveNo
        ? { ...row, status: '已确认', pending: false }
        : row,
    ),
  )
  return todo
}

// 稳定的自动化核查句柄：Playwright 脚本或控制台可直接读取台账与规则结果。
if (typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__FIBER_DELIVERY__ = {
    KEYS,
    SEED_A_CHECKOUT_NO,
    SEED_A_DELIVERY_NO,
    ensureLedgerSeed,
    resetDeliveryLedger,
    getCheckouts,
    getDeliveries,
    getArchiveTodos,
    getSupersessions,
    getCheckoutByNo,
    getCheckoutForReport,
    getDeliveriesForReport,
    verifyPhysicalByCheckoutNo,
    ensureCheckout,
    createNewCheckout,
    exportReportDelivery,
    redownloadDelivery,
    confirmAndReplaceVersion,
    completeArchiveTodo,
  }
}
