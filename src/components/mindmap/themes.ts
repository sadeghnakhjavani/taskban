import Themes from 'simple-mind-map-plugin-themes'

/** The library's built-in fallback: what any theme inherits for keys it does not set. */
const LIBRARY_DEFAULT_LINE = '#549688'

type ThemeConfig = Record<string, unknown>

/**
 * TaskBan's own themes, from the app palette (globals.css tokens converted to hex: SVG attributes
 * and the canvas text measurer do not understand oklch or CSS variables).
 */
function taskbanTheme(mode: 'dark' | 'light', fontFamily: string): ThemeConfig {
  const dark = mode === 'dark'
  const c = dark
    ? {
        bg: '#141414',
        line: '#737373',
        root: '#ededed',
        rootText: '#171717',
        second: '#262626',
        secondText: '#ededed',
        secondBorder: '#404040',
        text: '#d4d4d4',
        hover: '#a3a3a3',
      }
    : {
        bg: '#fafafa',
        line: '#a3a3a3',
        root: '#171717',
        rootText: '#ffffff',
        second: '#f0f0f0',
        secondText: '#171717',
        secondBorder: '#d4d4d4',
        text: '#404040',
        hover: '#525252',
      }
  const base = { fontFamily, hoverRectColor: c.hover, hoverRectRadius: 10 }
  return {
    backgroundColor: c.bg,
    lineColor: c.line,
    lineWidth: 2,
    lineStyle: 'curve',
    rootLineKeepSameInCurve: true,
    generalizationLineColor: c.line,
    generalizationLineWidth: 2,
    associativeLineColor: c.line,
    associativeLineTextColor: c.line,
    associativeLineActiveColor: c.hover,
    associativeLineTextFontFamily: fontFamily,
    paddingX: 16,
    paddingY: 8,
    root: {
      ...base,
      fillColor: c.root,
      color: c.rootText,
      fontSize: 20,
      fontWeight: 'bold',
      borderRadius: 12,
      borderWidth: 0,
    },
    second: {
      ...base,
      fillColor: c.second,
      color: c.secondText,
      fontSize: 16,
      borderColor: c.secondBorder,
      borderWidth: 1,
      borderRadius: 10,
      marginX: 90,
    },
    node: { ...base, fillColor: 'transparent', color: c.text, fontSize: 14, borderRadius: 8 },
    generalization: {
      ...base,
      fillColor: c.second,
      color: c.secondText,
      fontSize: 15,
      borderColor: c.line,
      borderWidth: 1,
      borderDasharray: '4,3',
      borderRadius: 10,
    },
  }
}

export const TASKBAN_THEMES = { dark: 'taskbanDark', light: 'taskbanLight' } as const

/** Persian / English names for every theme value. Ids come from the theme package. */
export const THEME_NAMES: Record<string, { en: string; fa: string }> = {
  taskbanLight: { fa: 'تسک‌بان روشن', en: 'TaskBan light' },
  taskbanDark: { fa: 'تسک‌بان تیره', en: 'TaskBan dark' },
  default: { fa: 'پیش‌فرض', en: 'Default' },
  classic: { fa: 'کلاسیک', en: 'Classic' },
  blackHumour: { fa: 'طنز سیاه', en: 'Black humour' },
  lateNightOffice: { fa: 'دفتر نیمه‌شب', en: 'Late-night office' },
  blackGold: { fa: 'سیاه و طلایی', en: 'Black gold' },
  orangeJuice: { fa: 'آب‌پرتقال', en: 'Orange juice' },
  neonLamp: { fa: 'چراغ نئون', en: 'Neon lamp' },
  darkNightLceBlade: { fa: 'تیغ یخی شب', en: 'Night ice blade' },
  dark: { fa: 'تیره', en: 'Dark' },
  dark2: { fa: 'تیره ۲', en: 'Dark 2' },
  dark3: { fa: 'تیره ۳', en: 'Dark 3' },
  dark4: { fa: 'تیره ۴', en: 'Dark 4' },
  dark5: { fa: 'تیره ۵', en: 'Dark 5' },
  dark6: { fa: 'تیره ۶', en: 'Dark 6' },
  dark7: { fa: 'تیره ۷', en: 'Dark 7' },
  skyGreen: { fa: 'سبز آسمانی', en: 'Sky green' },
  classicGreen: { fa: 'سبز کلاسیک', en: 'Classic green' },
  classicBlue: { fa: 'آبی کلاسیک', en: 'Classic blue' },
  blueSky: { fa: 'آبی آسمان', en: 'Blue sky' },
  brainImpairedPink: { fa: 'صورتی شاد', en: 'Bubblegum pink' },
  earthYellow: { fa: 'زرد خاکی', en: 'Earth yellow' },
  freshGreen: { fa: 'سبز تازه', en: 'Fresh green' },
  freshRed: { fa: 'قرمز تازه', en: 'Fresh red' },
  romanticPurple: { fa: 'بنفش رمانتیک', en: 'Romantic purple' },
  pinkGrape: { fa: 'انگور صورتی', en: 'Pink grape' },
  mint: { fa: 'نعنایی', en: 'Mint' },
  gold: { fa: 'طلایی', en: 'Gold' },
  vitalityOrange: { fa: 'نارنجی پرانرژی', en: 'Vital orange' },
  greenLeaf: { fa: 'برگ سبز', en: 'Green leaf' },
  minions: { fa: 'زرد شاد', en: 'Sunny yellow' },
  simpleBlack: { fa: 'مشکی ساده', en: 'Simple black' },
  courseGreen: { fa: 'سبز درسی', en: 'Course green' },
  coffee: { fa: 'قهوه', en: 'Coffee' },
  redSpirit: { fa: 'روح قرمز', en: 'Red spirit' },
  avocado: { fa: 'آووکادو', en: 'Avocado' },
  autumn: { fa: 'پاییز', en: 'Autumn' },
  oreo: { fa: 'کرم و کاکائو', en: 'Cookies & cream' },
  shallowSea: { fa: 'دریای کم‌عمق', en: 'Shallow sea' },
  lemonBubbles: { fa: 'حباب لیمویی', en: 'Lemon bubbles' },
  rose: { fa: 'رز', en: 'Rose' },
  seaBlueLine: { fa: 'خط آبی دریا', en: 'Sea-blue line' },
  morandi: { fa: 'موراندی', en: 'Morandi' },
  cactus: { fa: 'کاکتوس', en: 'Cactus' },
  ...Object.fromEntries(
    Array.from({ length: 14 }, (_, i) => {
      const n = i + 2
      return [`classic${n}`, { fa: `کلاسیک ${n.toLocaleString('fa-IR')}`, en: `Classic ${n}` }]
    }),
  ),
}

export const themeName = (value: string, fa: boolean) => {
  const name = THEME_NAMES[value]
  return name ? (fa ? name.fa : name.en) : value
}

export const THEME_GROUPS = {
  taskban: [TASKBAN_THEMES.light, TASKBAN_THEMES.dark],
  dark: Themes.darkList.map((t) => t.value),
  light: ['default', ...Themes.lightList.map((t) => t.value)],
}

const lineColors = new Map<string, string>()

/** Registers the package themes and ours on the MindMap class (once per page load). */
export function registerThemes(MindMap: { defineTheme(name: string, config: ThemeConfig): void }) {
  Themes.init(MindMap)
  // The canvas measurer needs a real family name, not the next/font CSS variable.
  const font = getComputedStyle(document.body).fontFamily || 'Vazirmatn, sans-serif'
  for (const mode of ['light', 'dark'] as const) {
    const config = taskbanTheme(mode, font)
    MindMap.defineTheme(TASKBAN_THEMES[mode], config)
    lineColors.set(TASKBAN_THEMES[mode], config.lineColor as string)
  }
  for (const t of [...Themes.darkList, ...Themes.lightList]) {
    lineColors.set(t.value, (t.theme.lineColor as string) ?? LIBRARY_DEFAULT_LINE)
  }
}

/**
 * Relationship lines and their labels default to near-black in every package theme, which
 * vanishes on dark backgrounds. Paint them with the theme's own branch colour instead.
 */
export const relationshipOverrides = (value: string): ThemeConfig => {
  const line = lineColors.get(value) ?? LIBRARY_DEFAULT_LINE
  return { associativeLineColor: line, associativeLineTextColor: line }
}
