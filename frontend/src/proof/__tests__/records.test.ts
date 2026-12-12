import { beforeEach, describe, expect, it } from 'vitest'
import { resetStorage } from './helpers'
import {
  effectiveProofs,
  listProofs,
  listReleases,
  markProof,
  recordRelease,
  registerProof,
  reviseProof,
} from '@/proof/records'
import { errataProofs, printableProofs } from '@/proof/printing'
import type { Proof, ProofInput } from '@/proof/records'

function input(overrides: Partial<ProofInput> = {}): ProofInput {
  return { paper: 'P-01', number: '1', body: '<p>原稿</p>', audience: '考生', note: '内部备注', ...overrides }
}

describe('校样登记与更正链', () => {
  beforeEach(() => { resetStorage() })

  it('登记的校样从待校起步，内部备注随记录留存但不影响正文', () => {
    const proof = registerProof(input())
    expect(proof.status).toBe('待校')
    expect(proof.note).toBe('内部备注')
    expect(listProofs()).toHaveLength(1)
  })

  it('缺正文时拒绝登记', () => {
    expect(() => registerProof(input({ body: '   ' }))).toThrow('校样正文')
  })

  it('准印后进入可签发范围，待校与内部用途不入选', () => {
    const approved = registerProof(input())
    markProof(approved.id, '准印')
    registerProof(input({ number: '2', body: '<p>待校题</p>' }))
    registerProof(input({ number: '3', audience: '内部' }))
    const printable = printableProofs(listProofs(), 'P-01')
    expect(printable.map((proof) => proof.number)).toEqual(['1'])
  })

  it('更正稿从待校起步并挂到同一条复核链，原签发件原样保留', () => {
    const original = registerProof(input())
    markProof(original.id, '准印')
    const draft = reviseProof(original.id, input({ body: '<p>第二段重写稿</p>' }))
    expect(draft.status).toBe('待校')
    expect(draft.supersedes).toBe(original.id)
    expect(draft.revisionOf).toBe(original.id)
    // 旧件未被覆盖：文字、状态都还在。
    const kept = listProofs().find((proof) => proof.id === original.id)!
    expect(kept.body).toBe('<p>原稿</p>')
    expect(kept.status).toBe('准印')
  })

  it('新稿待校期间现行有效件仍是原件，草稿不会被考生件取到', () => {
    const original = registerProof(input())
    markProof(original.id, '准印')
    reviseProof(original.id, input({ body: '<p>草稿</p>' }))
    const printable = printableProofs(listProofs(), 'P-01')
    expect(printable).toHaveLength(1)
    expect(printable[0].id).toBe(original.id)
    expect(printable[0].body).toBe('<p>原稿</p>')
  })

  it('退回的草稿同样不会顶替原件，且不混入现行有效件', () => {
    const original = registerProof(input())
    markProof(original.id, '准印')
    const draft = reviseProof(original.id, input({ body: '<p>被退回的稿</p>' }))
    markProof(draft.id, '退回')
    const effective = effectiveProofs(listProofs())
    expect(effective).toHaveLength(1)
    expect(effective[0].id).toBe(original.id)
  })

  it('新稿获准签发后现行有效件切换为新稿，旧件仍保留可对账', () => {
    const original = registerProof(input())
    markProof(original.id, '准印')
    const revision = reviseProof(original.id, input({ body: '<p>获准新文</p>' }))
    markProof(revision.id, '准印')
    const effective = effectiveProofs(listProofs())
    expect(effective).toHaveLength(1)
    expect(effective[0].id).toBe(revision.id)
    expect(effective[0].body).toBe('<p>获准新文</p>')
    // 旧件仍在存储里，可按原签发内容复查。
    const kept = listProofs().find((proof) => proof.id === original.id)!
    expect(kept.body).toBe('<p>原稿</p>')
    expect(printableProofs(listProofs(), 'P-01')[0].id).toBe(revision.id)
  })

  it('多轮重写共用同一链首，只有最新准印稿有效', () => {
    const original = registerProof(input())
    markProof(original.id, '准印')
    const second = reviseProof(original.id, input({ body: '<p>二稿</p>' }))
    markProof(second.id, '准印')
    const third = reviseProof(second.id, input({ body: '<p>三稿草稿</p>' }))
    expect(third.revisionOf).toBe(original.id)
    const effective = effectiveProofs(listProofs())
    expect(effective).toHaveLength(1)
    expect(effective[0].id).toBe(second.id)
  })

  it('更正稿不得改动试卷号或题号，避免凭据错位', () => {
    const original = registerProof(input())
    markProof(original.id, '准印')
    expect(() => reviseProof(original.id, input({ number: '9' }))).toThrow('试卷号与题号')
  })

  it('勘误范围只含发生过替代的链', () => {
    const changed = registerProof(input({ number: '1' }))
    markProof(changed.id, '准印')
    const untouched = registerProof(input({ number: '2' }))
    markProof(untouched.id, '准印')
    const revision = reviseProof(changed.id, input({ number: '1', body: '<p>替代文</p>' }))
    markProof(revision.id, '准印')
    const errata = errataProofs(listProofs(), 'P-01')
    expect(errata.map((proof) => proof.number)).toEqual(['1'])
    const full = printableProofs(listProofs(), 'P-01')
    expect(full.map((proof) => proof.number).sort()).toEqual(['1', '2'])
  })

  it('签发台账逐次留痕，可凭台账辨认本次实际有效件', () => {
    const proof = registerProof(input())
    markProof(proof.id, '准印')
    recordRelease('P-01', 'full', [{ proofId: proof.id, number: '1' }])
    const revision = reviseProof(proof.id, input({ body: '<p>勘误文</p>' }))
    markProof(revision.id, '准印')
    recordRelease('P-01', 'errata', [{ proofId: revision.id, number: '1', supersedes: proof.id }])
    const releases = listReleases()
    expect(releases).toHaveLength(2)
    expect(releases[0].scope).toBe('full')
    expect(releases[1].scope).toBe('errata')
    expect(releases[1].entries[0].supersedes).toBe(proof.id)
  })

  it('不同题目各自成链，互不干扰', (): void => {
    const a = registerProof(input({ number: '1' }))
    const b = registerProof(input({ number: '2' }))
    markProof(a.id, '准印')
    markProof(b.id, '准印')
    const revisedA = reviseProof(a.id, input({ number: '1', body: '<p>新甲</p>' }))
    markProof(revisedA.id, '准印')
    const effective = effectiveProofs(listProofs()).sort((x, y) => x.number.localeCompare(y.number))
    expect(effective.map((proof) => [proof.number, proof.body] as [string, string])).toEqual([
      ['1', '<p>新甲</p>'],
      ['2', '<p>原稿</p>'],
    ])
  })
})

describe('Proof 类型形状', () => {
  it('更正稿字段完整', () => {
    resetStorage()
    const original = registerProof(input())
    const revision = reviseProof(original.id, input({ body: 'x' }))
    const keys: (keyof Proof)[] = ['id', 'paper', 'number', 'body', 'audience', 'note', 'status', 'enteredAt', 'supersedes', 'revisionOf']
    for (const key of keys) expect(revision).toHaveProperty(key)
  })
})
