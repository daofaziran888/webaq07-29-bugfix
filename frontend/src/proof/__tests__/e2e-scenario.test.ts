import { beforeEach, describe, expect, it } from 'vitest'
import { parseHTML } from 'linkedom'
import { resetStorage } from './helpers'
import { proofHTML } from '@/proof/content'
import { buildPrintDocument, errataProofs, printableProofs } from '@/proof/printing'
import {
  effectiveProofs,
  listProofs,
  listReleases,
  markProof,
  recordRelease,
  registerProof,
  reviseProof,
} from '@/proof/records'

// 无真实校情的两行校样说明：两段各自独立，第二段带相邻强调。
const ORIGINAL_BODY = '<div class="author-decor" data-note="作者装饰备注"><p>校样甲：这是第一段说明的原文。</p><p>校样乙：这是<em>第二段</em><strong>说明</strong>的原文。</p></div>'
const REVISED_BODY = '<div><p>校样甲：这是第一段说明的原文。</p><p>校样乙：这是重写后获准的第二段新文。</p></div>'

function previewParagraphs(body: string): string[] {
  const document = parseHTML(`<div id="root">${proofHTML(body)}</div>`).document
  return Array.from(document.querySelectorAll('#root > p')).map(node => node.textContent ?? '')
}

function printParagraphs(html: string): string[] {
  const document = parseHTML(html).document
  return Array.from(document.querySelectorAll('section div p')).map(node => node.textContent ?? '')
}

describe('端到端：两行校样说明的断句修复与更正流程', () => {
  beforeEach(() => { resetStorage() })

  it('两个入口各看一次：预览与考生下载都保留两段文字和分界', () => {
    const proof = registerProof({ paper: 'P-E2E', number: '7', body: ORIGINAL_BODY, audience: '考生', note: '内部留痕' })
    markProof(proof.id, '准印')

    // 入口一：印制校样预览（PrintProofs.vue 使用同一个 proofHTML）。
    const preview = previewParagraphs(ORIGINAL_BODY)
    expect(preview).toEqual([
      '校样甲：这是第一段说明的原文。',
      '校样乙：这是第二段说明的原文。',
    ])
    expect(proofHTML(ORIGINAL_BODY)).not.toContain('author-decor')
    expect(proofHTML(ORIGINAL_BODY)).not.toContain('data-note')

    // 入口二：考生下载文件。
    const html = buildPrintDocument(printableProofs(listProofs(), 'P-E2E'), 'P-E2E')
    expect(printParagraphs(html)).toEqual(preview)
    expect(html).not.toContain('内部留痕')
    // 相邻强调保留。
    expect(html).toContain('<em>第二段</em><strong>说明</strong>')
  })

  it('第二段退回重写：获准前后旧件都可复查，新签发不混旧句与草稿', () => {
    const original = registerProof({ paper: 'P-E2E', number: '7', body: ORIGINAL_BODY, audience: '考生', note: '' })
    markProof(original.id, '准印')

    // 校对人退回第二段，接班人立更正稿（待校）。
    const draft = reviseProof(original.id, { paper: 'P-E2E', number: '7', body: REVISED_BODY, audience: '考生', note: '' })
    expect(draft.status).toBe('待校')

    // 获准前：现行有效件仍是原件，按原签发内容可核对两段文字、断句和强调。
    let effective = effectiveProofs(listProofs())
    expect(effective).toHaveLength(1)
    expect(effective[0].id).toBe(original.id)
    expect(previewParagraphs(effective[0].body)[1]).toBe('校样乙：这是第二段说明的原文。')
    expect(effective[0].body).toContain('<em>第二段</em>')

    // 草稿不会被考生件取到，杜绝拿第一句旧值混第二句草稿。
    expect(printableProofs(listProofs(), 'P-E2E').map(p => p.id)).toEqual([original.id])

    // 草稿被退回一次再重立，原件依旧有效。
    markProof(draft.id, '退回')
    expect(printableProofs(listProofs(), 'P-E2E').map(p => p.id)).toEqual([original.id])
    const redraft = reviseProof(draft.id, { paper: 'P-E2E', number: '7', body: REVISED_BODY, audience: '考生', note: '' })
    markProof(redraft.id, '准印')

    // 获准后：按本次复核获准的文字核对，旧件仍在现场可逐字复查旧文字、段落与强调。
    effective = effectiveProofs(listProofs())
    expect(effective).toHaveLength(1)
    expect(effective[0].id).toBe(redraft.id)
    expect(previewParagraphs(effective[0].body)[1]).toBe('校样乙：这是重写后获准的第二段新文。')
    const keptOriginal = listProofs().find(p => p.id === original.id)!
    expect(keptOriginal.status).toBe('准印')
    expect(previewParagraphs(keptOriginal.body)[1]).toBe('校样乙：这是第二段说明的原文。')
  })

  it('同凭据领取：勘误件与完整重发都能辨认本次实际有效，旧件不混待审稿', () => {
    const original = registerProof({ paper: 'P-E2E', number: '7', body: ORIGINAL_BODY, audience: '考生', note: '' })
    markProof(original.id, '准印')
    // 先有一次完整签发（两份说明一起发给考务）。
    recordRelease('P-E2E', 'full', [{ proofId: original.id, number: '7' }])

    const revision = reviseProof(original.id, { paper: 'P-E2E', number: '7', body: REVISED_BODY, audience: '考生', note: '' })
    markProof(revision.id, '准印')

    // 方式一：只含第二段的勘误，考务继续配原件使用。
    const errataHtml = buildPrintDocument(errataProofs(listProofs(), 'P-E2E'), 'P-E2E', 'errata')
    const errataDoc = parseHTML(errataHtml).document
    expect(errataDoc.querySelectorAll('section').length).toBe(1)
    const errataSection = errataDoc.querySelector('section')!
    expect(errataSection.getAttribute('data-proof-id')).toBe(revision.id)
    expect(errataSection.getAttribute('data-revision-of')).toBe(original.id)
    expect(printParagraphs(errataHtml)).toEqual([
      '校样甲：这是第一段说明的原文。',
      '校样乙：这是重写后获准的第二段新文。',
    ])
    recordRelease('P-E2E', 'errata', [{ proofId: revision.id, number: '7', supersedes: original.id }])

    // 方式二：依同次复核重发完整两段，旧件仅供对账。
    const fullHtml = buildPrintDocument(printableProofs(listProofs(), 'P-E2E'), 'P-E2E', 'full')
    expect(printParagraphs(fullHtml)).toEqual([
      '校样甲：这是第一段说明的原文。',
      '校样乙：这是重写后获准的第二段新文。',
    ])
    const fullDoc = parseHTML(fullHtml).document
    const section = fullDoc.querySelector('section')!
    expect(section.getAttribute('data-revision-of')).toBe(original.id)
    expect(fullDoc.body.textContent).toContain('旧件仅供对账')
    recordRelease('P-E2E', 'full', [{ proofId: revision.id, number: '7', supersedes: original.id }])

    // 台账可凭同一原凭据辨认本次哪份实际有效；待审稿不存在于任何交付。
    const releases = listReleases()
    expect(releases).toHaveLength(3)
    expect(releases[2].entries[0].proofId).toBe(revision.id)
    const allDelivered = [...errataProofs(listProofs(), 'P-E2E'), ...printableProofs(listProofs(), 'P-E2E')]
      .flatMap(p => [p.id])
    expect(new Set(allDelivered).has(original.id)).toBe(false)
  })
})
