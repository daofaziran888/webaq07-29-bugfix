export type Audience = '考生' | '内部'
export type ProofStatus = '待校' | '准印' | '退回'
export type ReleaseScope = 'full' | 'errata'

export interface ProofInput {
  paper: string
  number: string
  body: string
  audience: Audience
  note: string
}

export interface Proof extends ProofInput {
  id: string
  status: ProofStatus
  enteredAt: string
  // 更正链：本记录是对 supersedes 所指旧校样（原件或上一稿）的重写。
  // revisionOf 指向链首（最初签发件），同一次复核产生的各稿共用同一个链首。
  supersedes?: string
  revisionOf?: string
}

export interface ReleaseEntry {
  proofId: string
  number: string
  supersedes?: string
}

export interface ProofRelease {
  id: string
  paper: string
  scope: ReleaseScope
  issuedAt: string
  entries: ReleaseEntry[]
}

const KEY = 'exam-proof-desk:print-proof-v1'
const RELEASE_KEY = 'exam-proof-desk:proof-release-v1'

export function listProofs(): Proof[] {
  const value = localStorage.getItem(KEY)
  return value ? JSON.parse(value) as Proof[] : []
}

function saveProofs(proofs: Proof[]): void {
  localStorage.setItem(KEY, JSON.stringify(proofs))
}

function normalize(input: ProofInput): ProofInput {
  return {
    paper: input.paper.trim(),
    number: input.number.trim(),
    body: input.body,
    audience: input.audience,
    note: input.note,
  }
}

export function registerProof(input: ProofInput): Proof {
  const proof: Proof = {
    ...normalize(input),
    id: crypto.randomUUID(),
    status: '待校',
    enteredAt: new Date().toISOString(),
  }
  if (!proof.paper || !proof.number || !proof.body.trim()) {
    throw new Error('请输入试卷号、题号和校样正文')
  }
  saveProofs([...listProofs(), proof])
  return proof
}

export function markProof(id: string, status: Exclude<ProofStatus, '待校'>): void {
  const proofs = listProofs()
  const proof = proofs.find((entry) => entry.id === id)
  if (!proof) throw new Error('找不到该份校样')
  proof.status = status
  saveProofs(proofs)
}

// 对已签发件或在途更正稿发起重写。旧件原样保留、永不覆盖，新稿从「待校」起步，
// 因此草稿不会混进任何已签发内容，也不会被考生件取到。
export function reviseProof(predecessorId: string, input: ProofInput): Proof {
  const proofs = listProofs()
  const predecessor = proofs.find((entry) => entry.id === predecessorId)
  if (!predecessor) throw new Error('找不到要更正的校样')
  const normalized = normalize(input)
  if (!normalized.paper || !normalized.number || !normalized.body.trim()) {
    throw new Error('请输入试卷号、题号和校样正文')
  }
  if (normalized.paper !== predecessor.paper || normalized.number !== predecessor.number) {
    throw new Error('更正稿必须沿用原件的试卷号与题号')
  }
  const revision: Proof = {
    ...normalized,
    id: crypto.randomUUID(),
    status: '待校',
    enteredAt: new Date().toISOString(),
    supersedes: predecessor.id,
    revisionOf: predecessor.revisionOf ?? predecessor.id,
  }
  saveProofs([...proofs, revision])
  return revision
}

function chainHead(proof: Proof): string {
  return proof.revisionOf ?? proof.id
}

// 每条更正链只返回一份现行有效件：最新一份「准印」记录。
// 待校/退回的草稿永远不会成为有效件；没有新准印稿时原件继续有效。
export function effectiveProofs(proofs: Proof[]): Proof[] {
  const chains = new Map<string, Proof[]>()
  for (const proof of proofs) {
    const head = chainHead(proof)
    chains.set(head, [...(chains.get(head) ?? []), proof])
  }
  const effective: Proof[] = []
  for (const chain of chains.values()) {
    const approved = chain
      .filter((proof) => proof.status === '准印')
      .sort((a, b) => a.enteredAt.localeCompare(b.enteredAt))
    effective.push(approved[approved.length - 1] ?? chain[0])
  }
  return effective
}

export function listReleases(): ProofRelease[] {
  const value = localStorage.getItem(RELEASE_KEY)
  return value ? JSON.parse(value) as ProofRelease[] : []
}

export function recordRelease(paper: string, scope: ReleaseScope, entries: ReleaseEntry[]): ProofRelease {
  const release: ProofRelease = {
    id: crypto.randomUUID(),
    paper,
    scope,
    issuedAt: new Date().toISOString(),
    entries,
  }
  localStorage.setItem(RELEASE_KEY, JSON.stringify([...listReleases(), release]))
  return release
}
