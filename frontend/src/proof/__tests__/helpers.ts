import { parseHTML } from 'linkedom'

// 测试在 node 环境运行，用 linkedom 装配与浏览器一致的最小 DOM 面。
const { window, document } = parseHTML('<!doctype html><html lang="zh-CN"><head></head><body></body></html>')

// linkedom 未实现 DOMImplementation，按 printing.ts 的用法补一个最小实现。
;(window.document as { implementation: DOMImplementation }).implementation = {
  createHTMLDocument(title: string): Document {
    const parsed = parseHTML(`<!doctype html><html><head><title>${title}</title></head><body></body></html>`)
    return parsed.document
  },
} as DOMImplementation

globalThis.window = window as unknown as Window & typeof globalThis
globalThis.document = document
;(globalThis as { Node: typeof Node }).Node = window.Node

const storage = new Map<string, string>()
globalThis.localStorage = {
  getItem: (key: string) => (storage.has(key) ? storage.get(key)! : null),
  setItem: (key: string, value: string) => { storage.set(key, String(value)) },
  removeItem: (key: string) => { storage.delete(key) },
  clear: () => storage.clear(),
  key: (index: number) => Array.from(storage.keys())[index] ?? null,
  get length() { return storage.size },
}

export function resetStorage(): void {
  storage.clear()
}
