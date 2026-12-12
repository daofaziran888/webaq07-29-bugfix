// 允许进入成品 DOM 的标签。允许清单之外的标签一律不进入最终 DOM：
// 普通区块容器（DIV 等）解包并保留内部内容；危险标签（SCRIPT/STYLE 等）整段丢弃。
const INLINE_TAGS = new Set(['EM', 'STRONG'])
const PARAGRAPH_TAGS = new Set(['P', 'LI'])
const LIST_TAGS = new Set(['OL', 'UL'])
// 作者附带的区块装饰：只解包，标签本身和其上的 class、备注类属性不进入最终 DOM。
const UNWRAP_TAGS = new Set(['DIV'])
// 这些标签的内容本身不是正文，连内容一起丢弃，绝不进入成品。
const DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'TITLE', 'META', 'LINK', 'HEAD', 'NOSCRIPT'])

type AppendInline = (node: Node) => void

function isElement(node: Node): node is Element {
  return node.nodeType === Node.ELEMENT_NODE
}

function openParagraph(parent: Node): AppendInline {
  const paragraph = document.createElement('p')
  parent.appendChild(paragraph)
  return (node: Node) => paragraph.appendChild(node)
}

// 行内上下文里的换行转成 <br>，文字逐行保留。
function appendText(text: string, sink: AppendInline): void {
  text.split(/\r\n?|\n/).forEach((line, index) => {
    if (index > 0) sink(document.createElement('br'))
    if (line) sink(document.createTextNode(line))
  })
}

export function proofBody(source: string): DocumentFragment {
  const input = document.createElement('template')
  input.innerHTML = source
  const safe = document.createDocumentFragment()

  // blockParent：块级节点的挂载点（文档碎片或列表）。
  // sink 为 null 表示当前在块级上下文；为函数表示在 P/LI/EM/STRONG 内部。
  function walk(parent: Node, blockParent: Node, sink: AppendInline | null): void {
    // 块级上下文里，相邻的行内内容（含相邻强调）共用同一个即时段落，
    // 遇到段落边界（换行、块级标签）后重新开段。
    let looseSink: AppendInline | null = null
    const ensureLoose = (): AppendInline => looseSink ??= openParagraph(blockParent)

    for (const node of parent.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent ?? ''
        if (sink) {
          appendText(text, sink)
        } else {
          text.split(/\r\n?|\n/).forEach((line, index) => {
            if (index > 0) looseSink = null
            if (line) ensureLoose()(document.createTextNode(line))
          })
        }
        continue
      }
      if (!isElement(node)) continue

      const tag = node.tagName
      if (DROP_TAGS.has(tag)) continue
      if (UNWRAP_TAGS.has(tag)) {
        walk(node, blockParent, sink)
        continue
      }
      if (tag === 'BR') {
        const target = sink ?? ensureLoose()
        target(document.createElement('br'))
        looseSink = null
        continue
      }
      if (INLINE_TAGS.has(tag)) {
        const element = document.createElement(tag.toLowerCase())
        walk(node, blockParent, (child) => element.appendChild(child))
        ;(sink ?? ensureLoose())(element)
        continue
      }
      if (PARAGRAPH_TAGS.has(tag)) {
        const element = document.createElement(tag.toLowerCase())
        blockParent.appendChild(element)
        walk(node, element, (child) => element.appendChild(child))
        looseSink = null
        continue
      }
      if (LIST_TAGS.has(tag)) {
        const element = document.createElement(tag.toLowerCase())
        blockParent.appendChild(element)
        walk(node, element, null)
        looseSink = null
        continue
      }
      // 白名单之外的未知标签：解包保留文字，不保留标签与任何属性。
      walk(node, blockParent, sink)
    }
  }

  walk(input.content, safe, null)
  return safe
}

export function proofHTML(source: string): string {
  const wrapper = document.createElement('div')
  wrapper.append(proofBody(source))
  return wrapper.innerHTML
}
