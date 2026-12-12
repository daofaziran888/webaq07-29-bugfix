<template>
  <section class="page">
    <header class="page-head">
      <div><h2>印制校样</h2><p class="page-desc">登记校样、核对印制范围并签发考生版；更正另立稿件，原签发件保留可对账。</p></div>
    </header>
    <form class="filter-bar" @submit.prevent="register">
      <label class="filter-item">试卷号<input v-model.trim="draft.paper" required></label>
      <label class="filter-item">题号<input v-model.trim="draft.number" required></label>
      <label class="filter-item">用途
        <select v-model="draft.audience"><option>考生</option><option>内部</option></select>
      </label>
      <label class="filter-item">校样正文<textarea v-model="draft.body" required /></label>
      <label class="filter-item">内部备注<input v-model="draft.note"></label>
      <button class="btn primary" type="submit">登记校样</button>
    </form>

    <form v-if="revisionTarget" class="filter-bar" @submit.prevent="submitRevision">
      <p>更正对象：{{ revisionTarget.paper }} 第 {{ revisionTarget.number }} 题（原件 {{ shortId(revisionTarget.id) }}）。重写稿从待校起步，原件不会被覆盖；请按本次复核获准的文字整稿录入，不要照抄旧句。</p>
      <label class="filter-item">更正正文<textarea v-model="revisionDraft.body" required /></label>
      <label class="filter-item">内部备注<input v-model="revisionDraft.note"></label>
      <button class="btn primary" type="submit">登记更正稿</button>
      <button class="btn" type="button" @click="cancelRevision">取消</button>
    </form>

    <p v-if="message" role="status">{{ message }}</p>
    <div class="table-scroll"><table class="data-table">
      <thead><tr><th>试卷号</th><th>题号</th><th>用途</th><th>校样预览</th><th>内部备注</th><th>版本</th><th>状态</th><th>办理</th></tr></thead>
      <tbody>
        <tr v-for="proof in proofs" :key="proof.id">
          <td>{{ proof.paper }}</td><td>{{ proof.number }}</td><td>{{ proof.audience }}</td>
          <td><div aria-label="校样预览" v-html="proofHTML(proof.body)" /></td>
          <td>{{ proof.note }}</td>
          <td>{{ lineage(proof) }}</td>
          <td>{{ proof.status }}</td>
          <td><button type="button" class="btn" @click="decide(proof.id, '准印')">准印</button>
            <button type="button" class="btn" @click="decide(proof.id, '退回')">退回</button>
            <button type="button" class="btn" @click="startRevision(proof)">更正</button></td>
        </tr>
        <tr v-if="!proofs.length"><td colspan="8">暂无校样</td></tr>
      </tbody>
    </table></div>

    <form class="filter-bar" @submit.prevent="issue('full')">
      <label class="filter-item">签发试卷号
        <select v-model="issuePaper" required><option disabled value="">选择试卷</option><option v-for="paper in papers" :key="paper">{{ paper }}</option></select>
      </label>
      <button class="btn" type="submit" :disabled="!available.length">下载完整考生校样</button>
      <button class="btn" type="button" :disabled="!errataAvailable.length" @click="issue('errata')">下载勘误件（仅替代题）</button>
      <p aria-live="polite">现行有效 {{ available.length }} 题，其中待勘误 {{ errataAvailable.length }} 题</p>
    </form>

    <div v-if="releases.length" class="table-scroll">
      <h3>签发台账</h3>
      <table class="data-table">
        <thead><tr><th>签发时间</th><th>试卷号</th><th>方式</th><th>本次有效题（凭据）</th></tr></thead>
        <tbody>
          <tr v-for="release in releases" :key="release.id">
            <td>{{ formatTime(release.issuedAt) }}</td>
            <td>{{ release.paper }}</td>
            <td>{{ release.scope === 'errata' ? '勘误件' : '完整件' }}</td>
            <td>
              <span v-for="entry in release.entries" :key="entry.proofId" class="release-entry">
                第 {{ entry.number }} 题 {{ shortId(entry.proofId) }}<template v-if="entry.supersedes"> 替代 {{ shortId(entry.supersedes) }}</template>
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { proofHTML } from '@/proof/content'
import {
  listProofs,
  listReleases,
  markProof,
  recordRelease,
  registerProof,
  reviseProof,
} from '@/proof/records'
import type { Proof, ProofInput, ReleaseEntry, ReleaseScope } from '@/proof/records'
import { downloadPrintDocument, errataProofs, printableProofs } from '@/proof/printing'

const draft = reactive<ProofInput>({ paper: '', number: '', body: '', audience: '考生', note: '' })
const proofs = ref(listProofs())
const releases = ref(listReleases())
const message = ref('')
const issuePaper = ref('')
const revisionTarget = ref<Proof | null>(null)
const revisionDraft = reactive({ body: '', note: '' })
const papers = computed(() => Array.from(new Set(proofs.value.map(proof => proof.paper))))
const available = computed(() => printableProofs(proofs.value, issuePaper.value))
const errataAvailable = computed(() => errataProofs(proofs.value, issuePaper.value))

function shortId(id: string): string {
  return id.slice(0, 8)
}

function lineage(proof: Proof): string {
  if (!proof.supersedes) return '原件'
  return proof.status === '准印' ? `更正稿（替代 ${shortId(proof.supersedes)}）` : `在途更正稿（拟替代 ${shortId(proof.supersedes)}）`
}

function formatTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

function register(): void {
  try {
    const proof = registerProof(draft)
    proofs.value = listProofs()
    issuePaper.value = proof.paper
    draft.number = ''
    draft.body = ''
    draft.note = ''
    message.value = '校样已登记'
  } catch (error) {
    message.value = error instanceof Error ? error.message : String(error)
  }
}

function decide(id: string, status: Exclude<Proof['status'], '待校'>): void {
  markProof(id, status)
  proofs.value = listProofs()
  message.value = `校样已${status}`
}

function startRevision(proof: Proof): void {
  revisionTarget.value = proof
  revisionDraft.body = ''
  revisionDraft.note = ''
}

function cancelRevision(): void {
  revisionTarget.value = null
  revisionDraft.body = ''
  revisionDraft.note = ''
}

function submitRevision(): void {
  if (!revisionTarget.value) return
  try {
    const created = reviseProof(revisionTarget.value.id, {
      paper: revisionTarget.value.paper,
      number: revisionTarget.value.number,
      body: revisionDraft.body,
      audience: revisionTarget.value.audience,
      note: revisionDraft.note,
    })
    proofs.value = listProofs()
    issuePaper.value = created.paper
    cancelRevision()
    message.value = '更正稿已登记，等待准印；原件仍为现行有效件'
  } catch (error) {
    message.value = error instanceof Error ? error.message : String(error)
  }
}

function issue(scope: ReleaseScope): void {
  const latest = listProofs()
  const selected = scope === 'errata'
    ? errataProofs(latest, issuePaper.value)
    : printableProofs(latest, issuePaper.value)
  if (!selected.length) {
    proofs.value = latest
    message.value = scope === 'errata' ? '当前试卷没有已获准的更正题' : '当前试卷没有可签发考生校样'
    return
  }
  const entries: ReleaseEntry[] = selected.map(proof => ({
    proofId: proof.id,
    number: proof.number,
    supersedes: proof.revisionOf && proof.revisionOf !== proof.id ? proof.revisionOf : undefined,
  }))
  recordRelease(issuePaper.value, scope, entries)
  releases.value = listReleases()
  downloadPrintDocument(latest, issuePaper.value, scope)
  proofs.value = latest
  message.value = scope === 'errata' ? '勘误件已下载，原件可继续配套使用' : '完整考生校样已下载，旧件仅供对账'
}
</script>

<style scoped>
.release-entry {
  display: inline-block;
  margin-right: 1em;
  white-space: nowrap;
}
</style>
