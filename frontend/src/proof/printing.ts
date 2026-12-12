import { proofHTML } from './content'
import { effectiveProofs } from './records'
import type { Proof, ReleaseScope } from './records'

// 考生件只取现行有效件：每条更正链最新一份「准印」，草稿与被替代的旧签发件都不入选。
export function printableProofs(proofs: Proof[], paper: string): Proof[] {
  return effectiveProofs(proofs).filter(
    (proof) => proof.paper === paper && proof.audience === '考生' && proof.status === '准印',
  )
}

// 勘误件只含本次复核里实际被替代过的题（带 revisionOf 的链），
// 其余题仍由原件继续配用，不重复下发。
export function errataProofs(proofs: Proof[], paper: string): Proof[] {
  return printableProofs(proofs, paper).filter((proof) => proof.revisionOf !== undefined)
}

function selectProofs(proofs: Proof[], paper: string, scope: ReleaseScope): Proof[] {
  return scope === 'errata' ? errataProofs(proofs, paper) : printableProofs(proofs, paper)
}

export function buildPrintDocument(proofs: Proof[], paper: string, scope: ReleaseScope = 'full'): string {
  const document = window.document.implementation.createHTMLDocument(`考生校样 ${paper}`)
  const heading = document.createElement('h1')
  heading.textContent = scope === 'errata' ? `考生校样勘误 ${paper}` : `考生校样 ${paper}`
  document.body.append(heading)

  const scopeLine = document.createElement('p')
  scopeLine.textContent = scope === 'errata'
    ? '本件为勘误，仅含下列题目的替代文字，须与原签发件配套使用；同题以本件为准。'
    : '本件为完整签发件，列明本卷当前实际有效题稿；此前签发的同题旧件仅供对账。'
  document.body.append(scopeLine)

  for (const proof of selectProofs(proofs, paper, scope)) {
    const section = document.createElement('section')
    // 凭据：题号 + 更正链链首，考务持同一原凭据即可辨认本次哪份实际有效。
    section.dataset.proofId = proof.id
    section.dataset.revisionOf = proof.revisionOf ?? ''
    const number = document.createElement('h2')
    number.textContent = `第 ${proof.number} 题`
    const status = document.createElement('p')
    status.className = 'release-note'
    status.textContent = proof.revisionOf ? '本次勘误替代件（替代同题原签发件）' : '原签发件'
    const body = document.createElement('div')
    body.innerHTML = proofHTML(proof.body)
    section.append(number, status, body)
    document.body.append(section)
  }
  document.documentElement.lang = 'zh-CN'
  return '<!doctype html>\n' + document.documentElement.outerHTML
}

export function downloadPrintDocument(proofs: Proof[], paper: string, scope: ReleaseScope = 'full'): void {
  const url = URL.createObjectURL(
    new Blob([buildPrintDocument(proofs, paper, scope)], { type: 'text/html;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = scope === 'errata' ? `proof-${paper}-errata.html` : `proof-${paper}.html`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
