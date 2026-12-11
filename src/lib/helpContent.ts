/**
 * The feature guide shown on `/help`, in both languages side by side. Keep it in step with the
 * app: a new or changed feature gets its line here (shortcuts live in `shortcuts.ts`).
 */
import type { Locale } from './i18n/digits'

type Text = Record<Locale, string>

export type HelpIcon =
  | 'account'
  | 'calendar'
  | 'card'
  | 'meetings'
  | 'mindmaps'
  | 'notes'
  | 'projects'
  | 'radar'
  | 'team'
  | 'whiteboard'

export type HelpSection = { href?: string; icon: HelpIcon; items: Text[]; title: Text }

export const HELP_SECTIONS: HelpSection[] = [
  {
    icon: 'projects',
    href: '/projects',
    title: { fa: 'پروژه‌ها و برد', en: 'Projects and the board' },
    items: [
      {
        fa: 'هر پروژه سه ستون ثابت دارد: انجام‌نشده، در حال انجام و انجام‌شده. کارت را بکشید و در ستون دیگر رها کنید.',
        en: 'Every project has three fixed columns: to do, doing and done. Drag a card from one to another.',
      },
      {
        fa: 'زبانه‌های پروژه: برد، کارها (جدول با جست‌وجو و فیلتر)، تقویم، گانت، فایل‌ها و برچسب‌ها.',
        en: 'Project tabs: Board, Tasks (a table with search and filters), Calendar, Gantt, Files and Labels.',
      },
      {
        fa: 'در گانت، نوار کار را بکشید تا زمانش جابه‌جا شود، یا لبه‌اش را بکشید تا طولش تغییر کند.',
        en: 'On the Gantt chart, drag a bar to move it, or drag its edge to change its length.',
      },
      {
        fa: 'پروژه‌ی حذف‌شده ۳۰ روز در «پاک‌شده‌ها» می‌ماند و مالک محیط کار می‌تواند آن را برگرداند.',
        en: 'A deleted project stays in the trash for 30 days, and the workspace owner can restore it.',
      },
      {
        fa: 'صفحه‌ی «کارها» کارهای پروژه‌های شما را در یک فهرست نشان می‌دهد.',
        en: 'The Tasks page lists the tasks of your projects in one place.',
      },
    ],
  },
  {
    icon: 'card',
    title: { fa: 'کارت‌ها', en: 'Cards' },
    items: [
      {
        fa: 'هر کارت مسئول انجام، مسئول تأیید، اولویت، تاریخ شروع و سررسید، برچسب، چک‌لیست و پیوست دارد.',
        en: 'A card has assignees, approvers, priority, start and due dates, labels, a checklist and attachments.',
      },
      {
        fa: 'کار وقتی «تأییدشده» است که همه‌ی مسئولان تأیید آن را تیک زده باشند.',
        en: 'A task is approved once every approver has ticked it.',
      },
      {
        fa: 'فایل را روی کارت رها کنید یا بچسبانید تا پیوست شود.',
        en: 'Drop or paste a file onto a card to attach it.',
      },
      {
        fa: 'در نظرها با @ از همکار نام ببرید، به یک نظر پاسخ دهید و فایل بفرستید.',
        en: 'In comments, mention a teammate with @, reply to a comment and send files.',
      },
      {
        fa: 'لینکی که در توضیحات یا نظر بگذارید با پیش‌نمایش (عنوان و تصویر صفحه) نشان داده می‌شود.',
        en: 'A link in the description or a comment shows a preview with the page’s title and picture.',
      },
      {
        fa: 'کار می‌تواند تکرار شود (روزانه، هفتگی، ماهانه، سالانه) و به کارهای دیگر وابسته باشد.',
        en: 'A task can repeat (daily, weekly, monthly, yearly) and depend on other tasks.',
      },
      {
        fa: 'تاریخچه‌ی کارت همه‌ی تغییرها را نشان می‌دهد. کارت را می‌توان بایگانی کرد یا به پروژه‌ی دیگری برد.',
        en: 'Card history shows every change. A card can be archived or moved to another project.',
      },
      {
        fa: 'اگر کارت را بدون ذخیره ببندید، می‌توانید پیش‌نویس را نگه دارید و بعد ادامه دهید.',
        en: 'If you close a card without saving, you can keep the draft and continue later.',
      },
    ],
  },
  {
    icon: 'calendar',
    href: '/calendar',
    title: { fa: 'تقویم', en: 'Calendars' },
    items: [
      {
        fa: 'تقویم پروژه کارها را در روز سررسید، همراه یادآورها، تعطیلات و تولدها نشان می‌دهد. کار را به روز دیگری بکشید تا سررسیدش عوض شود.',
        en: 'A project calendar shows tasks on their due day, with reminders, holidays and birthdays. Drag a task to another day to change its due date.',
      },
      {
        fa: 'کارهای «بدون سررسید» در ستون کناری‌اند. آن‌ها را روی یک روز رها کنید.',
        en: 'Tasks without a due date sit in the side column. Drop one on a day to schedule it.',
      },
      {
        fa: '«تقویم من» کارها، جلسه‌ها و یادآورهای همه‌ی محیط‌های کارتان را یک‌جا نشان می‌دهد و می‌توان تقویم Google را به آن وصل کرد.',
        en: '“My calendar” shows the tasks, meetings and reminders of all your workspaces, and can connect Google Calendar.',
      },
      {
        fa: 'ستون کناری تقویم‌ها جمع می‌شود و انتخاب شما روی همین دستگاه می‌ماند.',
        en: 'The calendars’ side column can be collapsed, and your choice is remembered on this device.',
      },
    ],
  },
  {
    icon: 'meetings',
    href: '/meetings',
    title: { fa: 'جلسه‌ها', en: 'Meetings' },
    items: [
      {
        fa: 'برای هر جلسه زمان، مکان، حاضران، دستور جلسه، صورت‌جلسه و اقدام‌ها را ثبت کنید.',
        en: 'Record a meeting’s time, place, attendees, agenda, minutes and action items.',
      },
      {
        fa: 'اگر جلسه به پروژه‌ای وصل باشد، هر اقدام را می‌توان به کار آن پروژه تبدیل کرد.',
        en: 'When a meeting belongs to a project, an action item can become one of its tasks.',
      },
      {
        fa: 'با لینک عمومی، کسی که حساب ندارد هم می‌تواند جلسه را ببیند.',
        en: 'A public link lets someone without an account view the meeting.',
      },
    ],
  },
  {
    icon: 'team',
    href: '/team',
    title: { fa: 'محیط کار و همکاران', en: 'Workspaces and people' },
    items: [
      {
        fa: 'می‌توانید بین محیط‌های کار جابه‌جا شوید. هر محیط کار پروژه‌ها و آدم‌های خودش را دارد.',
        en: 'Switch between workspaces; each has its own projects and people.',
      },
      {
        fa: 'مدیر پروژه با شماره‌ی موبایل دعوت می‌کند. اگر آن شخص عضو محیط کار نباشد، اول مالک تأیید می‌کند و بعد خودش دعوت را می‌پذیرد یا رد می‌کند.',
        en: 'A project admin invites by mobile number. For someone outside the workspace, the owner approves first; then they accept or reject.',
      },
      {
        fa: 'مالک محیط کار پروژه می‌سازد و حذف می‌کند. مدیر پروژه دعوت، برچسب‌ها و فایل‌ها را مدیریت می‌کند.',
        en: 'The workspace owner creates and deletes projects. Project admins manage invitations, labels and files.',
      },
    ],
  },
  {
    icon: 'radar',
    href: '/radar',
    title: { fa: 'رادار', en: 'Radar' },
    items: [
      {
        fa: 'گزارش پیشرفت پروژه‌ها، کارهای عقب‌افتاده، بار کاری و فعالیت‌های اخیر، برای خودتان یا کل محیط کار.',
        en: 'Project progress, overdue tasks, workload and recent activity, for you or for the whole workspace.',
      },
    ],
  },
  {
    icon: 'notes',
    href: '/notes',
    title: { fa: 'یادداشت‌های من', en: 'My notes' },
    items: [
      {
        fa: 'متن، فهرست، تصویر یا دست‌نویس بنویسید، رنگ و برچسب بدهید و سنجاق کنید.',
        en: 'Write text, lists, pictures or handwriting; colour, label and pin them.',
      },
      {
        fa: 'برای یادداشت یادآور بگذارید و آن را با دیگران به اشتراک بگذارید.',
        en: 'Set a reminder on a note and share it with others.',
      },
      {
        fa: 'یادداشت‌ها را می‌توان بایگانی کرد. یادداشت حذف‌شده ۷ روز در «پاک‌شده‌ها» می‌ماند.',
        en: 'Notes can be archived. A deleted note stays in the trash for 7 days.',
      },
    ],
  },
  {
    icon: 'whiteboard',
    href: '/whiteboards',
    title: { fa: 'وایت‌برد', en: 'Whiteboards' },
    items: [
      {
        fa: 'وایت‌برد شخصی بسازید و برای دیدن یا ویرایش با دیگران به اشتراک بگذارید.',
        en: 'Make a whiteboard and share it for viewing or editing.',
      },
      {
        fa: 'با لینک عمومی، دیگران بدون ورود تغییرها را زنده می‌بینند ولی نمی‌توانند چیزی را عوض کنند.',
        en: 'With a public link, people watch it live without signing in, and cannot change anything.',
      },
    ],
  },
  {
    icon: 'mindmaps',
    href: '/mindmaps',
    title: { fa: 'نقشه‌های ذهنی', en: 'Mind maps' },
    items: [
      {
        fa: 'ایده‌ها را شاخه‌به‌شاخه بچینید و نقشه را با دیگران به اشتراک بگذارید.',
        en: 'Lay ideas out branch by branch and share the map with others.',
      },
    ],
  },
  {
    icon: 'account',
    href: '/me',
    title: { fa: 'حساب من', en: 'My account' },
    items: [
      {
        fa: 'با شماره‌ی موبایل و کد پیامکی وارد می‌شوید. نام، عکس و تاریخ تولدتان را اینجا تغییر دهید.',
        en: 'Sign in with your mobile number and an SMS code. Change your name, photo and birth date here.',
      },
      {
        fa: 'زبان (فارسی یا انگلیسی) و حالت روشن یا تیره را از پایین منو عوض کنید.',
        en: 'Switch the language (Persian or English) and light or dark mode at the bottom of the menu.',
      },
      {
        fa: 'طرح رایگان یک محیط کار، یک پروژه و سه یادداشت دارد.',
        en: 'The free plan includes one workspace, one project and three notes.',
      },
    ],
  },
]
