/**
 * Excalidraw's fonts have no Persian glyphs, so Persian text falls back to whatever system font the
 * browser picks. Every Excalidraw font string ends with the `Xiaolai` fallback (CJK), so we add a
 * Vazirmatn face to that family limited to the Arabic-script range: Persian then renders in
 * Vazirmatn — the app's own font — whichever Excalidraw font style is chosen, on screen and in exports.
 */
const ARABIC_RANGE =
  'U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC'

let loading: null | Promise<void> = null

export const EXCALIDRAW_ASSET_PATH = '/excalidraw/'

/** Registers the Persian face once and resolves when it's ready to draw with. */
export function loadPersianFont(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  ;(window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = EXCALIDRAW_ASSET_PATH
  if (!loading) {
    const face = new FontFace('Xiaolai', `url(${EXCALIDRAW_ASSET_PATH}fonts/Vazirmatn/vazirmatn-arabic-wght-normal.woff2) format("woff2")`, {
      display: 'swap',
      unicodeRange: ARABIC_RANGE,
      weight: '100 900',
    })
    document.fonts.add(face)
    loading = face.load().then(
      () => undefined,
      () => undefined, // a missing font must never block the board
    )
  }
  return loading
}
