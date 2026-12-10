<template>
  <section class="page archive-workbench" data-module="archive" data-testid="archive-workbench">
    <header class="page-head">
      <div>
        <h2>资料归档工作台</h2>
        <p class="page-desc">
          凭甲版签出号查验实物，兼容既有签出的甲版；乙版确认替代后，为准备发布的乙版另生成确切档号的归档待办。
        </p>
      </div>
      <div class="page-actions">
        <button class="btn" data-testid="archive-refresh" type="button" @click="refreshAll">刷新台账</button>
      </div>
    </header>

    <div class="archive-grid">
      <article class="work-card verify-card" data-testid="verify-card">
        <h3>签出号查验实物</h3>
        <p class="card-hint">输入巡线报告版本的签出号（如甲版既有签出号），核验归档室实物与签出版本是否一致。</p>
        <form class="verify-form" @submit.prevent="handleVerify">
          <input
            v-model="checkoutNoInput"
            class="verify-input"
            data-testid="verify-checkout-no"
            placeholder="请输入甲版签出号，如 QC-R7-A-20261203-001"
            aria-label="签出号"
          />
          <button class="btn primary" data-testid="verify-physical" type="submit">查验实物</button>
        </form>

        <div v-if="verification" class="verify-result" :class="verification.ok ? 'verify-ok' : 'verify-fail'" data-testid="verify-result">
          <template v-if="verification.ok && verification.checkout">
            <p data-testid="verify-ok" class="verify-title">✅ {{ verification.message }}</p>
            <dl class="verify-dl">
              <dt>签出号</dt><dd data-testid="verified-checkout-no">{{ verification.checkout.checkoutNo }}</dd>
              <dt>报告系列 / 区段</dt><dd>{{ verification.checkout.seriesCode }} · {{ verification.checkout.section }}</dd>
              <dt>刊期</dt><dd>{{ verification.checkout.issue || verification.row?.['刊期'] || '—' }}</dd>
              <dt>签出版本</dt><dd data-testid="verified-version">{{ verification.checkout.versionLabel }}</dd>
              <dt>签出状态</dt><dd>{{ verification.checkout.state }}（{{ verification.checkout.source === 'seed' ? '既有签出记录' : '工作台签出' }}）</dd>
              <dt>实物档号</dt><dd data-testid="verified-physical-archive-no">{{ verification.checkout.physical?.archiveNo ?? '—' }}</dd>
              <dt>实物位置</dt><dd>{{ verification.checkout.physical?.location ?? '—' }}</dd>
            </dl>
            <p class="verify-compat" data-testid="verify-compat">
              查验兼容既有签出的甲版：该签出仍指向甲版报告，不会被乙版替代动作更新。
            </p>
          </template>
          <p v-else data-testid="verify-fail" class="verify-title">❌ {{ verification.message }}</p>
        </div>
      </article>

      <article class="work-card todo-card" data-testid="archive-todos-panel">
        <h3>归档待办（确切档号）</h3>
        <p class="card-hint">乙版确认并替代甲版后自动生成；档号唯一对应准备发布的乙版资料。</p>
        <ul v-if="todos.length" class="todo-list" data-testid="archive-todos">
          <li
            v-for="todo in todos"
            :key="todo.todoNo"
            class="todo-item"
            :data-testid="`archive-todo-${todo.reportId}`"
            :data-archive-no="todo.archiveNo"
          >
            <div class="todo-main">
              <span class="todo-archive-no" :data-testid="`archive-no-${todo.reportId}`">{{ todo.archiveNo }}</span>
              <span class="todo-title">{{ todo.title }}</span>
              <span class="todo-reason">{{ todo.reason }}</span>
              <span class="todo-meta">
                刊期 {{ todo.issue }} · 区段 {{ todo.section }} · {{ todo.versionLabel }} ·
                关联签出号 {{ todo.checkoutNo ?? '—' }}
              </span>
            </div>
            <span class="todo-state" :class="`state-${todo.state}`">{{ todo.state }}</span>
            <button
              v-if="todo.state === '待归档'"
              class="btn primary"
              type="button"
              :data-testid="`complete-todo-${todo.reportId}`"
              @click="handleComplete(todo.reportId)"
            >
              办理归档
            </button>
          </li>
        </ul>
        <p v-else class="empty-state" data-testid="archive-todos-empty">暂无归档待办</p>
      </article>
    </div>

    <article class="work-card">
      <h3>签出台账</h3>
      <div class="table-scroll">
        <table class="data-table archive-checkout-table">
          <thead>
            <tr>
              <th>签出号</th><th>区段</th><th>刊期</th><th>版本</th><th>报告ID</th>
              <th>状态</th><th>实物档号</th><th>签出时间</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="co in checkouts" :key="co.checkoutNo" :data-testid="`checkout-row-${co.reportId}-${co.checkoutNo}`">
              <td class="checkout-no-cell" data-testid="checkout-list-no">{{ co.checkoutNo }}</td>
              <td>{{ co.section }}</td>
              <td>{{ co.issue }}</td>
              <td>{{ co.versionLabel }}</td>
              <td>{{ co.reportId }}</td>
              <td>{{ co.state }}</td>
              <td>{{ co.physical?.archiveNo ?? '—' }}</td>
              <td>{{ formatTime(co.checkedOutAt) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </article>

    <article class="work-card">
      <h3>资料归档登记</h3>
      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th v-for="column in archiveFields" :key="column">{{ column }}</th>
              <th>当前状态</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in archiveRows" :key="String(row.id)" :data-testid="`row-${row.id}`" :data-status="String(row.status)">
              <td v-for="column in archiveFields" :key="column">{{ row[column] ?? '—' }}</td>
              <td>{{ row.status }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </article>
  </section>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

import { listEntries, moduleMeta } from '@/api/local-service'
import {
  completeArchiveTodo,
  ensureLedgerSeed,
  getArchiveTodos,
  getCheckouts,
  onLedgerChange,
  verifyPhysicalByCheckoutNo,
  type PhysicalVerification,
} from '@/api/delivery-service'
import type { ArchiveTodo, CheckoutRecord } from '@/domain/report-delivery'
import type { EntryRow } from '@/data/types'

const archiveFields = moduleMeta('archive').fields

const checkoutNoInput = ref('')
const verification = ref<PhysicalVerification | null>(null)
const todos = ref<ArchiveTodo[]>([])
const checkouts = ref<CheckoutRecord[]>([])
const archiveRows = ref<EntryRow[]>([])

function formatTime(iso: string): string {
  return iso.replace('T', ' ').slice(0, 16)
}

function refreshAll() {
  ensureLedgerSeed()
  todos.value = getArchiveTodos()
  checkouts.value = getCheckouts()
  archiveRows.value = listEntries('archive').items
}

function handleVerify() {
  const no = checkoutNoInput.value.trim()
  if (!no) {
    verification.value = { ok: false, message: '请输入签出号' }
    return
  }
  verification.value = verifyPhysicalByCheckoutNo(no)
}

function handleComplete(reportId: number) {
  completeArchiveTodo(reportId)
  refreshAll()
}

let unsubscribe: (() => void) | null = null
onMounted(() => {
  refreshAll()
  unsubscribe = onLedgerChange(refreshAll)
  window.addEventListener('focus', refreshAll)
})
onUnmounted(() => {
  unsubscribe?.()
  window.removeEventListener('focus', refreshAll)
})
</script>
