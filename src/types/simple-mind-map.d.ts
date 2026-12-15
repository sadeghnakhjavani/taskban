// simple-mind-map ships no TypeScript types in its npm package; keep these minimal and local.
declare module 'simple-mind-map' {
  const MindMap: any
  export default MindMap
}
declare module 'simple-mind-map/src/plugins/*.js' {
  const Plugin: any
  export default Plugin
}
declare module 'simple-mind-map-plugin-themes' {
  type ThemeItem = { name: string; theme: Record<string, unknown>; value: string }
  const Themes: { darkList: ThemeItem[]; init(MindMap: unknown): void; lightList: ThemeItem[] }
  export default Themes
}
declare module 'simple-mind-map/src/core/render/node/quickCreateChildBtn.js' {
  const methods: Record<string, (...args: any[]) => void>
  export default methods
}
declare module 'simple-mind-map/src/utils/index.js' {
  export function checkSmmFormatData(data: unknown): { data: any; isSmm: boolean }
  export function handleSelfCloseTags(str: string): string
  export function removeHTMLEntities(str: string): string
}
declare module 'simple-mind-map/src/core/render/TextEdit.js' {
  const TextEdit: { prototype: Record<string, (...args: any[]) => any> }
  export default TextEdit
}
