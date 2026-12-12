import { beforeEach, describe, expect, it } from 'vitest'
import { parseHTML } from 'linkedom'
import { resetStorage } from './helpers'
import { buildPrintDocument, errataProofs, printableProofs } from '@/proof/printing'
import { listProofs, markProof, registerProof, reviseProof } from '@/proof/records'
import type { ProofInput } from '@/proof/records'

function input(overrides: Partial<ProofInput> = {}): ProofInput {
  return {
    paper: 'P-01',
    number: '1',
    body: '<div><p>校样甲：首行说明。</p><p>校样乙：次行说明。</p></div>',
    audience: '考生',
    note: '内部备注不得外泄',
    ...overrides,
  }
}

function parse(source: string) {
  return parseHTML(source).document
}

describe('考生打印文档（考生下载入口）', () => {
  beforeEach(() => { resetStorage() })

  it('完整签发件里两段说明仍是两个独立段落，文字与分界可核对且强调保留', () => {
    const proof = registerProof(input({
      body: '<div><p>校样甲：<em>首行</em>说明。</p><p>校样乙：次行说明。</p></div>',
    }))
    markProof(proof.id, '准印')
    const document = parse(buildPrintDocument(printableProofs(listProofs(), 'P-01'), 'P-01'))
    const paragraphs = document.querySelectorAll('section div p')
    expect(paragraphs.length).toBe(2)
    expect(paragraphs[0].textContent).toBe('校样甲：首行说明。')
    expect(paragraphs[1].textContent).toBe('校样乙：次行说明。')
    expect(document.querySelectorAll('section div em').length).toBe(1)
    expect(document.documentElement.lang).toBe('zh-CN')
    expect(document.querySelector('h1')!.textContent).toBe('考生校样 P-01')
  })

  it('内部备注不进入考生文件，作者装饰标签也不出现', () => {
    const proof = registerProof(input())
    markProof(proof.id, '准印')
    const html = buildPrintDocument(printableProofs(listProofs(), 'P-01'), 'P-01')
    expect(html).not.toContain('内部备注不得外泄')
    // 作者录入的装饰 DIV 已被解包；成品题面里只剩程序生成的单个包裹 div。
    const document = parse(html)
    const bodyDivs = document.querySelectorAll('section div')
    expect(bodyDivs.length).toBe(1)
    expect(bodyDivs[0].innerHTML).toBe('<p>校样甲：首行说明。</p><p>校样乙：次行说明。</p>')
  })

  it('勘误件只含被替代的题，并标明替代关系与原凭据', () => {
    const original = registerProof(input({ number: '1' }))
    markProof(original.id, '准印')
    const other = registerProof(input({ number: '2', body: '<p>未改动题</p>' }))
    markProof(other.id, '准印')
    const revision = reviseProof(original.id, input({
      number: '1',
      body: '<div><p>校样甲：首行说明。</p><p>校样乙：<strong>获准新文</strong>。</p></div>',
    }))
    markProof(revision.id, '准印')

    const errataDoc = parse(buildPrintDocument(errataProofs(listProofs(), 'P-01'), 'P-01', 'errata'))
    expect(errataDoc.querySelectorAll('section').length).toBe(1)
    const section = errataDoc.querySelector('section')!
    expect(section.getAttribute('data-proof-id')).toBe(revision.id)
    expect(section.getAttribute('data-revision-of')).toBe(original.id)
    expect(errataDoc.querySelector('h1')!.textContent).toContain('勘误')
    expect(errataDoc.body.textContent).toContain('配套使用')
    const paragraphs = errataDoc.querySelectorAll('section div p')
    expect(paragraphs[0].textContent).toBe('校样甲：首行说明。')
    expect(paragraphs[1].textContent).toBe('校样乙：获准新文。')

    const fullDoc = parse(buildPrintDocument(printableProofs(listProofs(), 'P-01'), 'P-01', 'full'))
    expect(fullDoc.querySelectorAll('section').length).toBe(2)
    const revisedSection = Array.from(fullDoc.querySelectorAll('section'))
      .find((node) => node.getAttribute('data-proof-id') === revision.id)!
    expect(revisedSection.querySelector('.release-note')!.textContent).toContain('替代')
  })

  it('新稿待校或退回期间，下载内容仍按原签发文字，草稿不混入', () => {
    const original = registerProof(input({ body: '<p>原件文字</p>' }))
    markProof(original.id, '准印')
    const draft = reviseProof(original.id, input({ body: '<p>待审草稿文字</p>' }))
    let document = parse(buildPrintDocument(printableProofs(listProofs(), 'P-01'), 'P-01'))
    expect(document.querySelector('section div p')!.textContent).toBe('原件文字')
    markProof(draft.id, '退回')
    document = parse(buildPrintDocument(printableProofs(listProofs(), 'P-01'), 'P-01'))
    expect(document.querySelector('section div p')!.textContent).toBe('原件文字')
  })
})
