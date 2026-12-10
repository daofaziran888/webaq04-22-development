<template>
  <div class="modal-backdrop delivery-dialog-backdrop" data-testid="delivery-dialog" @click.self="emit('close')">
    <form class="modal delivery-dialog" @submit.prevent="handleGenerate">
      <header class="dialog-head">
        <h3>导出交付凭据</h3>
        <button class="btn ghost" type="button" data-testid="delivery-close" @click="emit('close')">关闭</button>
      </header>
      <p class="dialog-desc">
        针对指定日期与区段生成导出交付；交付前独立核对刊期、区段与签出版本，凭据只绑定唯一版本，不混甲乙。
      </p>

      <label class="create-field">
        <span>指定日期（巡线日期）</span>
        <input v-model="form.date" type="date" data-testid="delivery-date" placeholder="如 2026-12-03" />
      </label>
      <label class="create-field">
        <span>指定区段</span>
        <input v-model="form.section" type="text" data-testid="delivery-section" placeholder="如 R-7 / FT-7" />
      </label>
      <label class="create-field">
        <span>签出版本</span>
        <select v-model="form.version" data-testid="delivery-version">
          <option value="">不限版本（需唯一匹配）</option>
          <option value="甲版">甲版</option>
          <option value="乙版">乙版</option>
          <option value="正本">正本</option>
        </select>
      </label>
      <label class="create-field">
        <span>刊期（可选，填写后一并核对）</span>
        <input v-model="form.issue" type="text" data-testid="delivery-issue" placeholder="如 2026年第49期" />
      </label>

      <div v-if="verifyMessage" class="verify-result" :class="verifyOk ? 'verify-ok' : 'verify-fail'" data-testid="delivery-verify-result">
        <p>{{ verifyMessage }}</p>
        <ul v-if="check">
          <li>刊期：{{ check.issue.expected }} / 报告 {{ check.issue.actual }} <b>{{ check.issue.ok ? '一致' : '不一致' }}</b></li>
          <li>区段：{{ check.section.expected }} / 报告 {{ check.section.actual }} <b>{{ check.section.ok ? '一致' : '不一致' }}</b></li>
          <li>签出版本：{{ check.version.expected }} / 报告 {{ check.version.actual }} <b>{{ check.version.ok ? '一致' : '不一致' }}</b></li>
        </ul>
      </div>

      <div v-if="lastResult" class="delivery-success" data-testid="delivery-success">
        <p>{{ lastResult.message }}</p>
        <p class="delivery-success-numbers">
          交付号 <b data-testid="dialog-delivery-no">{{ lastResult.delivery.deliveryNo }}</b>
          ｜签出号 <b data-testid="dialog-checkout-no">{{ lastResult.checkout.checkoutNo }}</b>
          ｜档号关联见资料归档工作台
        </p>
      </div>

      <div class="page-actions dialog-actions">
        <button class="btn" type="button" data-testid="delivery-verify" @click="handleVerify">核对交付条件</button>
        <button class="btn primary" type="submit" data-testid="delivery-generate" :disabled="generating">
          {{ generating ? '生成中…' : '核对无误并下载交付件' }}
        </button>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'

import { listRows } from '@/data/local-store'
import { exportReportDelivery } from '@/api/delivery-service'
import {
  locateDeliveryRow,
  verifyTriple,
  type TripleCheck,
} from '@/domain/report-delivery'
import type { EntryRow } from '@/data/types'

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'generated'): void
}>()

const form = reactive({ date: '', section: '', version: '', issue: '' })
const verifyMessage = ref('')
const verifyOk = ref(false)
const check = ref<TripleCheck | null>(null)
const matchedRow = ref<EntryRow | null>(null)
const generating = ref(false)
const lastResult = ref<ReturnType<typeof exportReportDelivery> | null>(null)

function currentRequest() {
  return {
    date: form.date.trim(),
    section: form.section.trim(),
    version: form.version.trim(),
    issue: form.issue.trim(),
  }
}

function handleVerify() {
  const request = currentRequest()
  if (!request.date && !request.section) {
    verifyOk.value = false
    verifyMessage.value = '请至少填写指定日期或指定区段，再进行核对。'
    check.value = null
    matchedRow.value = null
    return
  }
  const result = locateDeliveryRow(listRows('report'), request)
  if (!result.ok) {
    verifyOk.value = false
    verifyMessage.value = result.message
    check.value = null
    matchedRow.value = null
    return
  }
  matchedRow.value = result.row
  check.value = result.check ?? verifyTriple(request, result.row)
  verifyOk.value = true
  verifyMessage.value = `三项核对一致：定位到 ${result.row['区段编号']} ${String(result.row['签出版本'] ?? result.row['生效版本'])}（报告 id ${result.row.id}），可生成单版本交付件。`
}

function handleGenerate() {
  if (!matchedRow.value) {
    handleVerify()
    if (!matchedRow.value) return
  }
  const request = currentRequest()
  const recheck = verifyTriple(request, matchedRow.value)
  if (!recheck.ok) {
    verifyOk.value = false
    verifyMessage.value = `核对未通过：${recheck.mismatches.join('；')}`
    return
  }
  generating.value = true
  try {
    const result = exportReportDelivery(matchedRow.value, 'auto')
    lastResult.value = result
    verifyOk.value = true
    verifyMessage.value = result.mode === 'refetch' ? '该交付件为原交付件的再次获取。' : '交付件已生成并开始下载。'
    emit('generated')
  } finally {
    generating.value = false
  }
}
</script>
