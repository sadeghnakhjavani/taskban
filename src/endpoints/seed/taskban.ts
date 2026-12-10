/**
 * Demo data for TaskBan: 20 people, 15 projects in one workspace, with labels, tasks, checklists,
 * approvals, comments, calendar events and notes.
 *
 * Additive and safe to re-run: people and labels are matched, a project that already has more than
 * a couple of tasks is left alone, nothing is deleted.
 */
import type { Payload } from 'payload'

import type { Note, User } from '@/payload-types'
import { normalizeIranMobile } from '@/lib/mobile/normalize'

/** The first person owns the workspace (set to `pro`, so it can hold more than one project). */
const PEOPLE: [mobile: string, name: string][] = [
  ['09120247054', 'صادق نخجوانی'],
  ['09120248054', 'محسن نخجوانی'],
  ['09122393089', 'امیرحسین خضری'],
  ['09122222222', 'امید ضرغامی'],
  ['09103333333', 'مارال رمضانی'],
  ['09194444444', 'یگانه صابری'],
  // Invented people.
  ['09000000001', 'سارا محمدی'],
  ['09000000002', 'علی رضایی'],
  ['09000000003', 'نگار حسینی'],
  ['09000000004', 'رضا کریمی'],
  ['09000000005', 'مریم احمدی'],
  ['09000000006', 'حسین موسوی'],
  ['09000000007', 'الناز جعفری'],
  ['09000000008', 'پویا اکبری'],
  ['09000000009', 'نیلوفر صادقی'],
  ['09000000010', 'کیان فرهادی'],
  ['09000000011', 'شیما قاسمی'],
  ['09000000012', 'آرش نوروزی'],
  ['09000000013', 'پریسا شریفی'],
  ['09000000014', 'بهنام رستمی'],
]

type Kind = 'app' | 'data' | 'ops' | 'site'

const PROJECTS: { aliases?: string[]; color: string; kind: Kind; name: string }[] = [
  { name: 'اپ تلویزیون اکوایران', aliases: ['اپلیکیشن تلویزیون اکوایران'], color: '#ef4444', kind: 'app' },
  { name: 'باز طراحی سایت دنیای اقتصاد', color: '#3b82f6', kind: 'site' },
  { name: 'باز طراحی سایت اقتصادنیوز', color: '#f97316', kind: 'site' },
  { name: 'داشبورد تحلیل شبکه های اجتماعی', color: '#8b5cf6', kind: 'data' },
  { name: 'امور روزانه مدیریت تکنولوژی', color: '#64748b', kind: 'ops' },
  { name: 'باز طراحی سوپر اپ دنیای اقتصاد', color: '#0ea5e9', kind: 'app' },
  { name: 'چی چند کجا', color: '#10b981', kind: 'app' },
  { name: 'باز طراحی سایت انتشارات دنیای اقتصاد', color: '#a16207', kind: 'site' },
  { name: 'باز طراحی سایت مرکز همایش ها', color: '#ec4899', kind: 'site' },
  { name: 'سامانه اشتراک و پرداخت', color: '#14b8a6', kind: 'data' },
  { name: 'پادکست دنیای اقتصاد', color: '#d946ef', kind: 'app' },
  { name: 'آرشیو دیجیتال روزنامه', color: '#78716c', kind: 'data' },
  { name: 'کمپین نمایشگاه رسانه', color: '#f59e0b', kind: 'ops' },
  { name: 'سامانه تبلیغات و آگهی', color: '#6366f1', kind: 'data' },
  { name: 'زیرساخت و امنیت', color: '#dc2626', kind: 'ops' },
]

const COMMON = [
  'جلسه نیازسنجی با تحریریه',
  'تدوین نقشه راه سه‌ماهه',
  'تهیه مستندات فنی',
  'رفع باگ‌های گزارش‌شده هفته گذشته',
  'بازبینی دسترسی کاربران',
  'گزارش پیشرفت برای مدیریت',
]

const TASKS: Record<Kind, string[]> = {
  app: [
    'طراحی صفحه اصلی اپلیکیشن',
    'پیاده‌سازی ورود با کد پیامکی',
    'پخش‌کننده ویدئو با کیفیت تطبیقی',
    'ارسال اعلان خبر فوری',
    'حالت تاریک',
    'ذخیره برای مطالعه آفلاین',
    'اتصال به API محتوا',
    'تست روی دستگاه‌های قدیمی',
    'انتشار نسخه آزمایشی در بازار',
    'بهبود زمان اجرای اولیه',
  ],
  site: [
    'طراحی وایرفریم صفحه نخست',
    'طراحی صفحه خبر در موبایل',
    'مهاجرت آرشیو مطالب قدیمی',
    'بهینه‌سازی سئو و ریدایرکت‌ها',
    'کاهش زمان بارگذاری (Core Web Vitals)',
    'جستجوی پیشرفته مطالب',
    'جایگاه‌های تبلیغاتی جدید',
    'صفحه نویسندگان',
    'بازبینی تایپوگرافی فارسی',
    'تست دسترس‌پذیری',
  ],
  data: [
    'طراحی مدل داده',
    'جمع‌آوری داده از منابع',
    'نمودار روند بازدید',
    'گزارش هفتگی خودکار',
    'خروجی اکسل',
    'تعریف شاخص‌های کلیدی',
    'پایش خطاهای دریافت داده',
    'کش کردن گزارش‌های سنگین',
    'فیلتر بازه زمانی شمسی',
    'سطح دسترسی گزارش‌ها',
  ],
  ops: [
    'بررسی پشتیبان‌گیری شبانه',
    'به‌روزرسانی گواهی SSL',
    'پایش سرورها و هشدارها',
    'تمدید لایسنس نرم‌افزارها',
    'تحویل لپ‌تاپ همکار جدید',
    'بررسی لاگ‌های امنیتی',
    'هماهنگی با تأمین‌کننده اینترنت',
    'پاکسازی فضای ذخیره‌سازی',
    'برنامه شیفت پشتیبانی',
    'تهیه فهرست تجهیزات',
  ],
}

const LABELS: [name: string, color: string][] = [
  ['طراحی', '#8b5cf6'],
  ['فنی', '#3b82f6'],
  ['محتوا', '#10b981'],
  ['فوری', '#ef4444'],
  ['باگ', '#f97316'],
]

const COMMENTS = [
  'نسخه اولیه را بارگذاری کردم، لطفاً نگاه کنید.',
  'این مورد تا آخر هفته آماده می‌شود.',
  'با تیم تحریریه هماهنگ شد.',
  'یک مشکل در موبایل دیدم، دارم بررسی می‌کنم.',
  'خیلی خوب شده 👏',
  'می‌شود اولویت این کار را بالاتر ببریم؟',
  'منتظر پاسخ تأمین‌کننده هستیم.',
  'روی سرور آزمایشی منتشر شد.',
  'لطفاً مستندات را هم اضافه کنید.',
  'تست شد، مشکلی ندارد ✅',
]

const REPLIES = ['حتماً، انجام می‌دهم.', 'ممنون، بررسی کردم.', 'موافقم 👍', 'تا فردا خبر می‌دهم.']

const CHECKLIST = ['بررسی نیازمندی‌ها', 'طراحی اولیه', 'پیاده‌سازی', 'تست', 'تأیید نهایی']

const richText = (text: string) => ({
  root: {
    type: 'root',
    direction: 'rtl' as const,
    format: '' as const,
    indent: 0,
    version: 1,
    children: [
      {
        type: 'paragraph',
        direction: 'rtl' as const,
        format: '' as const,
        indent: 0,
        version: 1,
        children: [{ type: 'text', detail: 0, format: 0, mode: 'normal', style: '', text, version: 1 }],
      },
    ],
  },
})

export const seedTaskban = async (payload: Payload): Promise<void> => {
  // Same data on every fresh run.
  let state = 1405
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647
  const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1))
  const pick = <T>(list: T[]) => list[int(0, list.length - 1)]!
  const sample = <T>(list: T[], count: number) => {
    const pool = [...list]
    return Array.from({ length: Math.min(count, pool.length) }, () => pool.splice(int(0, pool.length - 1), 1)[0]!)
  }
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString()
  /** Acting as this person: they become the creator and the actor in the radar. */
  const as = (user: User) => ({ ...user, collection: 'users' as const })

  payload.logger.info('— Seeding TaskBan people...')
  const people: User[] = []
  for (const [raw, name] of PEOPLE) {
    const mobile = normalizeIranMobile(raw)!
    const found = await payload.find({ collection: 'users', where: { mobile: { equals: mobile } }, depth: 0, limit: 1 })
    let user = found.docs[0]
    if (!user)
      user = await payload.create({
        collection: 'users',
        data: { kind: 'human', mobile, name, plan: 'free' },
        depth: 0,
        context: { skipPersonalWorkspace: true },
      })
    else if (!user.name) user = await payload.update({ collection: 'users', id: user.id, data: { name }, depth: 0 })
    people.push(user)
  }

  let owner = people[0]!
  const owned = await payload.find({
    collection: 'workspaces',
    where: { owner: { equals: owner.id } },
    sort: 'createdAt',
    depth: 0,
    limit: 1,
  })
  const workspace =
    owned.docs[0] ??
    (await payload.create({
      collection: 'workspaces',
      data: { name: 'میز کار من', owner: owner.id, members: [] },
      depth: 0,
    }))

  // Everyone joins before any project exists: project members must be workspace members.
  const joined = new Map<number, { role: 'workspace_member'; user: number }>()
  for (const row of workspace.members ?? []) {
    const id = typeof row.user === 'object' ? row.user.id : row.user
    joined.set(id, { role: 'workspace_member', user: id })
  }
  for (const person of people.slice(1)) joined.set(person.id, { role: 'workspace_member', user: person.id })
  await payload.update({
    collection: 'workspaces',
    id: workspace.id,
    data: { members: [...joined.values()] },
    depth: 0,
  })

  owner = await payload.update({
    collection: 'users',
    id: owner.id,
    data: { plan: 'pro', activeWorkspace: workspace.id },
    depth: 0,
  })
  for (const person of people.slice(1))
    await payload.update({ collection: 'users', id: person.id, data: { activeWorkspace: workspace.id }, depth: 0 })

  for (const [index, spec] of PROJECTS.entries()) {
    const found = await payload.find({
      collection: 'projects',
      where: { and: [{ workspace: { equals: workspace.id } }, { name: { in: [spec.name, ...(spec.aliases ?? [])] } }] },
      depth: 0,
      limit: 1,
    })
    let project = found.docs[0]
    if (project) {
      const { totalDocs } = await payload.count({ collection: 'tasks', where: { project: { equals: project.id } } })
      if (totalDocs > 2) continue
    }

    // The named people are in more projects than the rest.
    const team = [
      ...new Map(
        [owner, ...sample(people.slice(1, 6), int(2, 4)), ...sample(people.slice(6), int(2, 5))].map((p) => [p.id, p]),
      ).values(),
    ]
    const admins = new Set([owner.id, team[1]!.id])
    const members = new Map<number, { role: 'admin' | 'project_member'; user: number }>()
    for (const row of project?.members ?? []) {
      const id = typeof row.user === 'object' ? row.user.id : row.user
      members.set(id, { role: row.role, user: id })
    }
    for (const p of team) members.set(p.id, { role: admins.has(p.id) ? 'admin' : 'project_member', user: p.id })

    project = project
      ? await payload.update({
          collection: 'projects',
          id: project.id,
          data: { members: [...members.values()] },
          depth: 0,
        })
      : await payload.create({
          collection: 'projects',
          data: {
            workspace: workspace.id,
            name: spec.name,
            color: spec.color,
            description: `پروژه «${spec.name}» — برنامه‌ریزی، اجرا و پیگیری کارهای تیم.`,
            members: [...members.values()],
          },
          user: as(owner),
          depth: 0,
        })
    const projectId = project.id
    payload.logger.info(`— Seeding project ${index + 1}/${PROJECTS.length}: ${spec.name}`)

    const labels: number[] = []
    for (const [name, color] of LABELS) {
      const existing = await payload.find({
        collection: 'labels',
        where: { and: [{ project: { equals: projectId } }, { name: { equals: name } }] },
        depth: 0,
        limit: 1,
      })
      const label =
        existing.docs[0] ??
        (await payload.create({ collection: 'labels', data: { project: projectId, name, color }, depth: 0 }))
      labels.push(label.id)
    }

    // One at a time: each card's board order follows the previous one.
    for (const title of sample([...TASKS[spec.kind], ...COMMON], int(9, 14))) {
      const creator = pick(team)
      const status = pick(['todo', 'todo', 'doing', 'doing', 'done'] as const)
      const assignees = sample(team, int(status === 'done' ? 1 : 0, 3))
      const steps = random() < 0.45 ? sample(CHECKLIST, int(2, 5)) : []
      // Most cards get a due day; work starts a few days to two weeks before it.
      const dueIn = random() < 0.75 ? int(-10, 25) : null
      const startIn = (dueIn ?? int(-3, 5)) - int(2, 14)

      const task = await payload.create({
        collection: 'tasks',
        data: {
          project: projectId,
          title,
          status,
          description: richText(`${title} برای «${spec.name}». جزئیات و معیار پذیرش در چک‌لیست و گفتگوها.`),
          priority: pick(['urgent', 'high', 'medium', 'medium', 'low'] as const),
          dueDate: dueIn === null ? null : day(dueIn),
          startDate: day(startIn),
          labels: sample(labels, int(0, 2)),
          assignees: assignees.map((p) => p.id),
          checklists: steps.length
            ? [
                {
                  title: 'مراحل انجام',
                  items: steps.map((text) => ({ text, done: status === 'done' || random() < 0.4 })),
                },
              ]
            : [],
          // `order` is filled by the collection's hook.
        } as never,
        user: as(creator),
        depth: 0,
      })

      // Some finished cards are fully approved, some are still waiting.
      if (status === 'done' && random() < 0.6)
        await payload.update({
          collection: 'tasks',
          id: task.id,
          data: { approvals: assignees.map((p) => p.id) },
          depth: 0,
        })

      let previous: { author: User; id: number } | null = null
      for (let n = pick([0, 0, 1, 2, 2, 3, 5]); n > 0; n--) {
        const author: User = pick(team)
        const reply: { author: User; id: number } | null = previous && random() < 0.4 ? previous : null
        const mentioned: User | null = !reply && random() < 0.25 ? pick(team) : null
        const comment: { id: number } = await payload.create({
          collection: 'comments',
          data: {
            task: task.id,
            body: reply ? pick(REPLIES) : `${mentioned ? `@${mentioned.name} ` : ''}${pick(COMMENTS)}`,
            parent: reply?.id,
            mentions: mentioned ? [mentioned.id] : [],
          },
          user: as(author),
          depth: 0,
        })
        previous = { author, id: comment.id }
      }
    }

    for (const title of sample(['جلسه هفتگی تیم', 'ارائه نسخه آزمایشی', 'بازبینی طراحی', 'موعد انتشار'], 2)) {
      const start = day(int(-5, 30))
      await payload.create({
        collection: 'project-reminders',
        data: { project: projectId, title, start, allDay: true, kind: 'reminder' },
        user: as(owner),
        depth: 0,
      })
    }
  }

  // Card dependencies, also on projects seeded before: some cards wait for an earlier-starting one.
  const allProjects = await payload.find({
    collection: 'projects',
    where: { workspace: { equals: workspace.id } },
    depth: 0,
    pagination: false,
    select: { members: true, name: true },
  })
  for (const project of allProjects.docs) {
    const cards = await payload.find({
      collection: 'tasks',
      where: { project: { equals: project.id } },
      depth: 0,
      pagination: false,
      sort: 'startDate',
      select: { dependsOn: true, startDate: true },
    })
    if (cards.docs.some((c) => (c.dependsOn ?? []).length)) continue
    // Only earlier cards are picked, so no loop can form.
    for (const [i, card] of cards.docs.entries()) {
      if (i < 2 || random() > 0.35) continue
      const before = sample(cards.docs.slice(0, i), int(1, 2)).map((c) => c.id)
      await payload.update({ collection: 'tasks', id: card.id, data: { dependsOn: before }, depth: 0 })
    }
  }

  // Meetings: a few held (with minutes, attendance and action items), today's and upcoming ones.
  const { totalDocs: meetingCount } = await payload.count({
    collection: 'meetings',
    // Keyed on a seeded title, so meetings made by hand don't stop it.
    where: { and: [{ workspace: { equals: workspace.id } }, { title: { equals: 'جلسه شروع فصل' } }] },
  })
  if (!meetingCount) {
    const at = (dayOffset: number, hour: number, minute = 0) => {
      const d = new Date(Date.now() + dayOffset * 86_400_000)
      d.setHours(hour, minute, 0, 0)
      return d
    }
    const now = new Date()
    const live = new Date(now.getTime() - 20 * 60_000)
    const later = new Date(now.getTime() + 2 * 60 * 60_000)
    const plan: { location: string; minutes?: number; start: Date; title: string; withProject: boolean }[] = [
      { location: 'اتاق جلسه ۲', start: at(-14, 10), title: 'جلسه شروع فصل', withProject: false },
      { location: 'https://meet.google.com/abc-defg-hij', start: at(-7, 11), title: 'بازبینی اسپرینت', withProject: true },
      { location: 'اتاق جلسه ۱', start: at(-3, 9, 30), title: 'جلسه هفتگی تیم', withProject: false },
      { location: 'https://meet.google.com/xyz-uvwx-rst', minutes: 45, start: at(-1, 15), title: 'بازبینی طراحی', withProject: true },
      { location: 'اتاق جلسه ۲', minutes: 60, start: live, title: 'هماهنگی انتشار نسخه جدید', withProject: true },
      { location: 'https://meet.google.com/qwe-rtyu-iop', minutes: 30, start: later, title: 'گفتگو با مشتری', withProject: true },
      { location: 'اتاق جلسه ۱', start: at(2, 10), title: 'جلسه هفتگی تیم', withProject: false },
      { location: 'دفتر مرکزی', start: at(5, 14), title: 'برنامه‌ریزی فصل بعد', withProject: false },
      { location: 'https://meet.google.com/lkj-hgfd-sap', start: at(9, 11), title: 'دموی محصول', withProject: true },
    ]
    for (const [i, spec] of plan.entries()) {
      const project = spec.withProject ? allProjects.docs[i % allProjects.docs.length] : undefined
      const pool = project
        ? people.filter((p) => project.members?.some((m) => (typeof m.user === 'object' ? m.user.id : m.user) === p.id))
        : people
      const attendees = [owner, ...sample(pool.filter((p) => p.id !== owner.id), int(2, 5))]
      const held = spec.start.getTime() + (spec.minutes ?? 60) * 60_000 < now.getTime()
      const started = spec.start.getTime() < now.getTime()
      const items = held
        ? sample(
            [
              'ارسال گزارش جلسه برای همه',
              'به‌روزرسانی زمان‌بندی پروژه',
              'هماهنگی با تیم طراحی',
              'آماده‌سازی نسخه آزمایشی',
              'پیگیری بازخورد مشتری',
              'بررسی هزینه‌ها',
            ],
            int(2, 4),
          )
        : []
      await payload.create({
        collection: 'meetings',
        data: {
          workspace: workspace.id,
          project: project?.id ?? null,
          title: spec.title,
          start: spec.start.toISOString(),
          end: new Date(spec.start.getTime() + (spec.minutes ?? 60) * 60_000).toISOString(),
          location: spec.location,
          agenda: '۱. مرور کارهای هفته گذشته\n۲. موانع و ریسک‌ها\n۳. اولویت‌های هفته آینده',
          minutes: held
            ? 'تصمیم گرفته شد زمان انتشار یک هفته جلوتر برود. مسئول هر بخش تا پایان هفته گزارش پیشرفت می‌دهد.'
            : '',
          attendees: attendees.map((p) => ({ user: p.id, present: started && random() < 0.8 })),
          guests: random() < 0.3 ? [{ name: 'نماینده مشتری' }] : [],
          actionItems: items.map((text) => ({
            text,
            assignee: pick(attendees).id,
            done: random() < 0.4,
          })),
        } as never,
        user: as(owner),
        depth: 0,
      })
    }

    // A reminder for today that mentions the owner.
    const first = allProjects.docs[0]
    if (first)
      await payload.create({
        collection: 'project-reminders',
        data: {
          project: first.id,
          title: 'ارسال گزارش هفتگی',
          start: at(0, 16).toISOString(),
          allDay: false,
          kind: 'reminder',
          mentions: [owner.id],
        },
        user: as(people[1] ?? owner),
        depth: 0,
      })
  }

  const notes = await payload.count({ collection: 'notes', where: { owner: { equals: owner.id } } })
  if (!notes.totalDocs) await seedNotes(payload, owner, people)

  payload.logger.info('TaskBan seed done.')
}

/** A landscape-ish picture drawn locally (no network): sky, sun and hills in one palette. */
const sceneImage = async (name: string, [sky, sun, near, far]: [string, string, string, string], w = 960, h = 640) => {
  const sharp = (await import('sharp')).default
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky}"/><stop offset="1" stop-color="#ffffff" stop-opacity=".85"/></linearGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#s)"/>
    <circle cx="${w * 0.72}" cy="${h * 0.32}" r="${h * 0.12}" fill="${sun}"/>
    <path d="M0 ${h * 0.62} Q ${w * 0.25} ${h * 0.42} ${w * 0.5} ${h * 0.6} T ${w} ${h * 0.55} V ${h} H 0 Z" fill="${far}"/>
    <path d="M0 ${h * 0.78} Q ${w * 0.3} ${h * 0.62} ${w * 0.6} ${h * 0.8} T ${w} ${h * 0.74} V ${h} H 0 Z" fill="${near}"/>
  </svg>`
  const data = await sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer()
  return { data, mimetype: 'image/jpeg', name: `${name}.jpg`, size: data.length }
}

/** Keep-style sample notes: plain text, with one picture, with several, checklists and labels. */
const seedNotes = async (payload: Payload, owner: User, people: User[]) => {
  payload.logger.info('— Seeding notes...')
  const media = async (name: string, alt: string, colors: [string, string, string, string], w?: number, h?: number) =>
    (await payload.create({ collection: 'media', data: { alt }, file: await sceneImage(name, colors, w, h), depth: 0 })).id

  const label = async (name: string) =>
    (await payload.create({ collection: 'note-labels', data: { name, owner: owner.id }, depth: 0 })).id
  const [work, personal, ideas] = [await label('کار'), await label('شخصی'), await label('ایده')]

  const dawn = await media('note-dawn', 'طلوع روی تپه‌ها', ['#ffb38a', '#fff1b8', '#5b7f4a', '#8fb37a'])
  const sea = await media('note-sea', 'غروب آبی', ['#6aa6d8', '#ffd27a', '#2f5d86', '#4f86b5'], 800, 800)
  const night = await media('note-night', 'شب کوهستان', ['#24304f', '#f4f1d0', '#1b2338', '#33416a'])
  const desert = await media('note-desert', 'کویر', ['#f2c98b', '#fff3d6', '#c98a47', '#e0a865'], 640, 900)

  const item = (text: string, done = false) => ({ done, text })
  const at = (days: number, hour: number) => {
    const d = new Date()
    d.setDate(d.getDate() + days)
    d.setHours(hour, 0, 0, 0)
    return d.toISOString()
  }
  type Seed = Partial<Note> & { title: string }
  const list: Seed[] = [
    { title: 'برنامه این هفته', content: 'پیگیری اپ اکوایران و بازطراحی سایت‌ها.', pinned: true, labels: [work], color: 'sand' },
    { title: 'ایده‌ها', content: 'خلاصه خبر صوتی برای سوپر اپ.', labels: [ideas] },
    { title: 'جلسه مدیریت', content: 'گزارش پیشرفت پروژه‌ها آماده شود.\nجمع‌بندی بودجه سه‌ماهه را هم ببرم.', labels: [work], reminderAt: at(1, 9) },
    { title: '', content: 'یادم باشد شارژر لپ‌تاپ را از دفتر بیاورم.' },
    { title: 'سفر آخر هفته', content: 'عکس‌های طلوع از بالای تپه. دفعه بعد زودتر راه بیفتیم.', images: [{ image: dawn }], labels: [personal], color: 'peach' },
    { title: 'آلبوم سفر جنوب', content: 'چند عکس از ساحل، کوه و کویر.', images: [{ image: sea }, { image: night }, { image: desert }], labels: [personal], pinned: true },
    { title: '', content: '', images: [{ image: night }], color: 'storm' },
    {
      title: 'خرید خانه',
      isList: true,
      checklist: [item('نان'), item('شیر'), item('میوه'), item('پنیر', true), item('چای', true)],
      labels: [personal],
      color: 'mint',
    },
    {
      title: 'کارهای انتشار نسخه جدید',
      isList: true,
      checklist: [item('نهایی‌کردن تست‌ها'), item('به‌روزرسانی مستندات'), item('آماده‌کردن یادداشت انتشار'), item('بازبینی کد', true)],
      labels: [work],
      pinned: true,
      reminderAt: at(2, 10),
    },
    {
      title: 'کتاب‌هایی که باید بخوانم',
      isList: true,
      checklist: [item('صد سال تنهایی'), item('بوف کور', true), item('کلیدر')],
      images: [{ image: desert }],
      labels: [ideas],
      color: 'dusk',
    },
    { title: 'لینک‌های مفید', content: 'مستندات Payload: https://payloadcms.com/docs', labels: [work], color: 'fog' },
    { title: 'قدیمی', content: 'این یادداشت بایگانی شده است.', archived: true },
  ]
  const partner = people[1]
  let order = Date.now()
  for (const note of list)
    await payload.create({
      collection: 'notes',
      data: {
        ...note,
        order: order--,
        owner: owner.id,
        ...(partner && note.title === 'کارهای انتشار نسخه جدید' ? { shares: [{ permission: 'edit', user: partner.id }] } : {}),
      },
      depth: 0,
    })
}
