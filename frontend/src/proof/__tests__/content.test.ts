import { beforeEach, describe, expect, it } from 'vitest'
import './helpers'
import { proofBody, proofHTML } from '@/proof/content'

function render(source: string): string {
  const wrapper = document.createElement('div')
  wrapper.append(proofBody(source))
  return wrapper.innerHTML
}

function renderText(source: string): string {
  const wrapper = document.createElement('div')
  wrapper.append(proofBody(source))
  return wrapper.textContent ?? ''
}

describe('proofBody 段落与断句', () => {
  beforeEach(() => { document.body.replaceChildren() })

  it('复现：两块普通区块里的两行校样说明在 DIV 解包后仍分成两段', () => {
    const source = '<div><p>校样甲：首行说明文字。</p><p>校样乙：次行说明文字。</p></div>'
    const html = render(source)
    expect(html).toContain('<p>校样甲：首行说明文字。</p>')
    expect(html).toContain('<p>校样乙：次行说明文字。</p>')
    // 装饰性 DIV 本身不进入最终 DOM。
    expect(html).not.toContain('<div')
  })

  it('textarea 的 loose 两行文本按换行升格为两个独立段落，不再塌成一行', () => {
    const source = '校样甲：首行说明文字。\n校样乙：次行说明文字。'
    const html = render(source)
    expect(html).toBe('<p>校样甲：首行说明文字。</p><p>校样乙：次行说明文字。</p>')
    expect(renderText(source)).not.toContain('校样甲校样乙')
  })

  it('CRLF 与裸 CR 换行同样切段', () => {
    expect(render('甲\r\n乙')).toBe('<p>甲</p><p>乙</p>')
    expect(render('甲\r乙')).toBe('<p>甲</p><p>乙</p>')
  })

  it('相邻强调保留在同一段落内', () => {
    const html = render('<p>请核对<em>校样甲</em><strong>校样乙</strong>两处。</p>')
    expect(html).toBe('<p>请核对<em>校样甲</em><strong>校样乙</strong>两处。</p>')
  })

  it('块级位置相邻的强调共用一个即时段落，中间不插多余边界', () => {
    const html = render('<em>甲</em><strong>乙</strong>')
    expect(html).toBe('<p><em>甲</em><strong>乙</strong></p>')
  })

  it('段落内换行转 <br>，文字不丢失', () => {
    const html = render('<p>第一句<br>第二句</p>')
    expect(html).toBe('<p>第一句<br>第二句</p>')
  })

  it('有序与无序列表及列表项保留', () => {
    const html = render('<ol><li>甲</li><li>乙</li></ol><ul><li>丙</li></ul>')
    expect(html).toBe('<ol><li>甲</li><li>乙</li></ol><ul><li>丙</li></ul>')
  })

  it('嵌套装饰区块解包后内部段落与强调仍完整', () => {
    const source = '<section class="decor" data-note="内部装饰"><div><p>外层<em>强调</em></p><div><p>内层</p></div></div></section>'
    const html = render(source)
    expect(html).toContain('<p>外层<em>强调</em></p>')
    expect(html).toContain('<p>内层</p>')
    expect(html).not.toMatch(/<(section|div|span)\b/)
    expect(html).not.toContain('data-note')
    expect(html).not.toContain('class=')
  })

  it('作者附带的区块装饰和备注属性不进入最终 DOM', () => {
    const source = '<div class="author-box" data-remark="留痕备注" style="color:red"><p note="x">正文</p></div>'
    const html = render(source)
    expect(html).toBe('<p>正文</p>')
  })

  it('危险标签整体丢弃，其文字也不进入成品', () => {
    const source = '<p>可见正文</p><script>alert(1)</script><style>.x{}</style>'
    const html = render(source)
    expect(html).toBe('<p>可见正文</p>')
    expect(html).not.toContain('alert')
    expect(html).not.toContain('.x{}')
  })

  it('未知标签解包保留文字，标签本身不保留', () => {
    const html = render('<article><p>甲</p><custom-tag>乙</custom-tag></article>')
    expect(html).toBe('<p>甲</p><p>乙</p>')
  })

  it('proofHTML 与 proofBody 输出一致', () => {
    const source = '<div><p>甲</p><p>乙</p></div>'
    expect(proofHTML(source)).toBe(render(source))
  })
})
