// @vitest-environment jsdom
// @ts-nocheck
/**
 * 巡线报告导出交付 / 签出 / 归档待办 —— 不变量测试。
 *
 * 锁定任务验收的核心规则：
 * - 实际种子构建出 62 份报告，FT-7 恰为甲撤回/乙确认两行，R-7 甲乙分立；
 * - 交付三项独立核对（刊期/区段/签出版本）与唯一匹配；
 * - 交付件只绑定单个报告版本，哈希稳定；
 * - 既有甲签出可凭签出号查验且不被乙替代改写；
 * - 乙替代甲幂等生成确切档号的归档待办与档案行；
 * - 再次导出复用原交付件（同号同哈希），新签出产生新号。
 */

import { beforeEach, describe, expect, it } from 'vitest'

import { buildReportRows } from '@/data/report-seed'
import { resetRows } from '@/data/local-store'
import {
  archiveNoFor,
  buildDeliveryArtifact,
  locateDeliveryRow,
  stableHash,
  verifyTriple,
  versionLabelOf,
} from '@/domain/report-delivery'
import {
  confirmAndReplaceVersion,
  ensureLedgerSeed,
  exportReportDelivery,
  getArchiveTodos,
  getCheckoutByNo,
  getDeliveries,
  verifyPhysicalByCheckoutNo,
} from '@/api/delivery-service'

beforeEach(() => {
  window.localStorage.clear()
  resetRows('report')
  resetRows('archive')
  ensureLedgerSeed()
})

describe('种子数据 — 62 份巡线报告与 FT-7 / R-7 版本对', () => {
  it('buildReportRows 恰好 62 行且 id 连续唯一', () => {
    const rows = buildReportRows()
    expect(rows).toHaveLength(62)
    expect(new Set(rows.map((r) => r.id)).size).toBe(62)
  })

  it('FT-7 检索命中恰好两行：61 甲版已撤回、62 乙版已确认', () => {
    const rows = buildReportRows().filter((r) => String(r['区段编号']) === 'FT-7')
    expect(rows.map((r) => r.id)).toEqual([61, 62])
    const jia = rows[0]
    const yi = rows[1]
    expect(versionLabelOf(jia)).toBe('甲版')
    expect(jia.status).toBe('已撤回')
    expect(String(jia['发现问题'])).toContain('甲版撤回')
    expect(versionLabelOf(yi)).toBe('乙版')
    expect(yi.status).toBe('已确认')
    expect(String(yi['发现问题'])).toContain('乙版确认')
  })

  it('R-7 甲乙两版是两条独立记录（59/60）', () => {
    const rows = buildReportRows().filter((r) => String(r['区段编号']) === 'R-7')
    expect(rows.map((r) => r.id).sort((a, b) => a - b)).toEqual([59, 60])
    expect(rows.find((r) => r.id === 59)['签出版本']).toBe('甲版')
    expect(rows.find((r) => r.id === 60)['签出版本']).toBe('乙版')
  })
})

describe('交付三项独立核对', () => {
  const rows = buildReportRows()
  const yi60 = rows.find((r) => r.id === 60)!

  it('刊期/区段/版本全部一致时 ok', () => {
    const check = verifyTriple(
      { date: '2026-12-03', section: 'R-7', version: '乙版', issue: '2026年第49期' },
      yi60,
    )
    expect(check.ok).toBe(true)
    expect(check.mismatches).toEqual([])
  })

  it('版本不符时给出 mismatch 且 ok=false', () => {
    const check = verifyTriple({ date: '2026-12-03', section: 'R-7', version: '甲版' }, yi60)
    expect(check.ok).toBe(false)
    expect(check.mismatches.join('；')).toContain('签出版本不符')
  })

  it('日期不符也会被独立拦截', () => {
    const check = verifyTriple({ date: '2026-12-10', section: 'R-7', version: '乙版' }, yi60)
    expect(check.ok).toBe(false)
    expect(check.mismatches.join('；')).toContain('巡线日期不符')
  })

  it('R-7 同日期不选版本时匹配到甲乙两行（歧义）', () => {
    const result = locateDeliveryRow(rows, { date: '2026-12-03', section: 'R-7' })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.candidates).toHaveLength(2)
  })

  it('指定乙版后唯一定位 id=60', () => {
    const result = locateDeliveryRow(rows, { date: '2026-12-03', section: 'R-7', version: '乙版' })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.row.id).toBe(60)
  })

  it('FT-7 + 甲版唯一定位已撤回的 61', () => {
    const result = locateDeliveryRow(rows, { date: '2026-12-05', section: 'FT-7', version: '甲版' })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.row.id).toBe(61)
      expect(result.row.status).toBe('已撤回')
    }
  })
})

describe('确切档号与单版本交付件', () => {
  it('档号规则确定且甲乙不同', () => {
    const rows = buildReportRows()
    expect(archiveNoFor(rows.find((r) => r.id === 59)!)).toBe('DA-2026-R7-A-0001')
    expect(archiveNoFor(rows.find((r) => r.id === 60)!)).toBe('DA-2026-R7-B-0001')
    expect(archiveNoFor(rows.find((r) => r.id === 62)!)).toBe('DA-2026-FT7-B-0001')
  })

  it('哈希对同一内容稳定、对不同内容敏感', () => {
    expect(stableHash('abc')).toBe(stableHash('abc'))
    expect(stableHash('abc')).not.toBe(stableHash('abd'))
    expect(stableHash('abc')).toMatch(/^[0-9A-F]{16}$/)
  })

  it('交付凭据清单有且仅有绑定的一行数据，不混甲乙', () => {
    const rows = buildReportRows()
    const rowA = rows.find((r) => r.id === 59)!
    const artifact = buildDeliveryArtifact({
      deliveryNo: 'DLV-R7-A-20261203-001',
      checkoutNo: 'QC-R7-A-20261203-001',
      row: rowA,
      createdAt: '2026-12-03T09:31:00+08:00',
    })
    const manifest = artifact.content.split('巡线报告清单（单版本）\n')[1].trim().split('\n')
    expect(manifest[0].startsWith('"id"')).toBe(true)
    const dataLines = manifest.slice(1)
    expect(dataLines).toHaveLength(1)
    expect(dataLines[0].startsWith('"59"')).toBe(true)
    expect(artifact.filename).toContain('DLV-R7-A-20261203-001')
    // 同输入再生成，校验码与内容完全一致（原交付件可重复取）
    const again = buildDeliveryArtifact({
      deliveryNo: 'DLV-R7-A-20261203-001',
      checkoutNo: 'QC-R7-A-20261203-001',
      row: rowA,
      createdAt: '2026-12-03T09:31:00+08:00',
    })
    expect(again.hash).toBe(artifact.hash)
    expect(again.content).toBe(artifact.content)
  })
})

describe('签出台账 — 既有甲版兼容与查验', () => {
  it('播种了 R-7 甲版签出与原始交付，签出号可归一化查找', () => {
    const co = getCheckoutByNo(' qc-r7-a-20261203-001 ')
    expect(co).toBeTruthy()
    expect(co?.reportId).toBe(59)
    expect(co?.version).toBe('甲')
    expect(co?.active).toBe(true)
  })

  it('凭甲版签出号查验实物，返回甲版行与实物档号', () => {
    const result = verifyPhysicalByCheckoutNo('QC-R7-A-20261203-001')
    expect(result.ok).toBe(true)
    expect(result.checkout?.versionLabel).toBe('甲版')
    expect(result.row?.id).toBe(59)
    expect(result.checkout?.physical?.archiveNo).toBe('DA-2026-R7-A-0001')
  })

  it('错误签出号查验失败', () => {
    const result = verifyPhysicalByCheckoutNo('QC-NOPE-000')
    expect(result.ok).toBe(false)
    expect(result.message).toContain('未查到')
  })

  it('再次导出甲版复用原交付件；签出新资料产生新号', () => {
    const rowA = buildReportRows().find((r) => r.id === 59)!
    const first = exportReportDelivery(rowA, 'auto')
    expect(first.mode).toBe('refetch')
    expect(first.delivery.deliveryNo).toBe('DLV-R7-A-20261203-001')
    const second = exportReportDelivery(rowA, 'auto')
    expect(second.delivery.deliveryNo).toBe(first.delivery.deliveryNo)
    expect(second.delivery.hash).toBe(first.delivery.hash)
    expect(second.delivery.content).toBe(first.delivery.content)

    const fresh = exportReportDelivery(rowA, 'new')
    expect(fresh.mode).toBe('new-checkout')
    expect(fresh.checkout.checkoutNo).not.toBe('QC-R7-A-20261203-001')
    expect(fresh.delivery.deliveryNo).not.toBe('DLV-R7-A-20261203-001')
    expect(fresh.delivery.content.split('巡线报告清单（单版本）\n')[1].trim().split('\n').slice(1)).toHaveLength(1)

    const all = getDeliveries()
    expect(all.some((d) => d.deliveryNo === 'DLV-R7-A-20261203-001')).toBe(true)
  })
})

describe('乙替代甲 — 归档待办与甲版不被改写', () => {
  it('确认乙并替代甲：生成确切档号待办/档案行，甲原样保留，重复触发幂等', () => {
    const result = confirmAndReplaceVersion(60)
    expect(result.ok).toBe(true)
    expect(result.archiveNo).toBe('DA-2026-R7-B-0001')
    expect(result.todo.state).toBe('待归档')
    expect(result.checkoutB.checkoutNo).toBe('QC-R7-B-20261210-001')

    const reportRows = window.localStorage.getItem('fiber-patrol-desk:entries')
    const reports = JSON.parse(reportRows!)['report']
    const jia = reports.find((r) => r.id === 59)
    const yi = reports.find((r) => r.id === 60)
    expect(jia.status).toBe('已确认')
    expect(jia['签出版本']).toBe('甲版')
    expect(yi.status).toBe('已确认')
    expect(yi['签出版本']).toBe('乙版')

    const todos = getArchiveTodos()
    expect(todos.filter((t) => t.reportId === 60)).toHaveLength(1)
    expect(todos[0].archiveNo).toBe('DA-2026-R7-B-0001')

    const archiveRows = JSON.parse(window.localStorage.getItem('fiber-patrol-desk:entries')!)['archive']
    expect(archiveRows.some((r) => r['档案编号'] === 'DA-2026-R7-B-0001')).toBe(true)

    // 既有甲签出仍指向 59
    const aCo = getCheckoutByNo('QC-R7-A-20261203-001')
    expect(aCo?.reportId).toBe(59)

    // 幂等：再替代一次不新增待办与档案
    confirmAndReplaceVersion(60)
    expect(getArchiveTodos().filter((t) => t.reportId === 60)).toHaveLength(1)
    const archiveAgain = JSON.parse(window.localStorage.getItem('fiber-patrol-desk:entries')!)['archive']
    expect(archiveAgain.filter((r) => r['档案编号'] === 'DA-2026-R7-B-0001')).toHaveLength(1)
  })

  it('两个版本各自的交付件不可能拼成一份甲乙混合清单', () => {
    confirmAndReplaceVersion(60)
    const rows = buildReportRows()
    const a = exportReportDelivery(rows.find((r) => r.id === 59)!, 'auto')
    const b = exportReportDelivery(rows.find((r) => r.id === 60)!, 'auto')
    const manifestA = a.delivery.content.split('巡线报告清单（单版本）\n')[1].trim().split('\n').slice(1)
    const manifestB = b.delivery.content.split('巡线报告清单（单版本）\n')[1].trim().split('\n').slice(1)
    expect(manifestA).toHaveLength(1)
    expect(manifestB).toHaveLength(1)
    expect(manifestA[0]).toContain('"59"')
    expect(manifestB[0]).toContain('"60"')
    expect(a.delivery.deliveryNo).not.toBe(b.delivery.deliveryNo)
  })
})
