import * as migration_20261209_125519_initial from './20261209_125519_initial';
import * as migration_20261209_151613_comments_replies_files from './20261209_151613_comments_replies_files';
import * as migration_20261209_200738_user_last_seen from './20261209_200738_user_last_seen';
import * as migration_20261209_211254_workspace_drop_avatar from './20261209_211254_workspace_drop_avatar';
import * as migration_20261209_221017_task_start_date from './20261209_221017_task_start_date';
import * as migration_20261209_225209_task_depends_on from './20261209_225209_task_depends_on';
import * as migration_20261210_084407_calendar_event_description from './20261210_084407_calendar_event_description';
import * as migration_20261210_091841_project_reminders from './20261210_091841_project_reminders';
import * as migration_20261210_092342_meetings from './20261210_092342_meetings';
import * as migration_20261210_095407_meeting_share from './20261210_095407_meeting_share';
import * as migration_20261210_115525_keep_notes from './20261210_115525_keep_notes';
import * as migration_20261210_185724_recurrence from './20261210_185724_recurrence';
import * as migration_20261210_192008_whiteboards from './20261210_192008_whiteboards';
import * as migration_20261210_193931_note_drawing from './20261210_193931_note_drawing';
import * as migration_20261210_213431_whiteboard_color from './20261210_213431_whiteboard_color';
import * as migration_20261211_131629_mcp from './20261211_131629_mcp';
import * as migration_20261211_201334_personal_trash_calendar_prefs from './20261211_201334_personal_trash_calendar_prefs';
import * as migration_20261211_201945_mindmap_share_token from './20261211_201945_mindmap_share_token';
import * as migration_20261211_205029_meetings_trash from './20261211_205029_meetings_trash';
import * as migration_20261215_095756_mindmap_preview from './20261215_095756_mindmap_preview';
import * as migration_20261215_112918_task_cover from './20261215_112918_task_cover';
import * as migration_20261215_114957_task_difficulty from './20261215_114957_task_difficulty';
import * as migration_20261216_090000_remove_project_reminders from './20261216_090000_remove_project_reminders';
import * as migration_20261216_120000_task_trash from './20261216_120000_task_trash';
import * as migration_20261219_120000_task_pinned from './20261219_120000_task_pinned';
import * as migration_20261219_130000_remove_project_color from './20261219_130000_remove_project_color';
import * as migration_20261219_150000_media_scope from './20261219_150000_media_scope';

export const migrations = [
  {
    up: migration_20261209_125519_initial.up,
    down: migration_20261209_125519_initial.down,
    name: '20261209_125519_initial',
  },
  {
    up: migration_20261209_151613_comments_replies_files.up,
    down: migration_20261209_151613_comments_replies_files.down,
    name: '20261209_151613_comments_replies_files',
  },
  {
    up: migration_20261209_200738_user_last_seen.up,
    down: migration_20261209_200738_user_last_seen.down,
    name: '20261209_200738_user_last_seen',
  },
  {
    up: migration_20261209_211254_workspace_drop_avatar.up,
    down: migration_20261209_211254_workspace_drop_avatar.down,
    name: '20261209_211254_workspace_drop_avatar',
  },
  {
    up: migration_20261209_221017_task_start_date.up,
    down: migration_20261209_221017_task_start_date.down,
    name: '20261209_221017_task_start_date',
  },
  {
    up: migration_20261209_225209_task_depends_on.up,
    down: migration_20261209_225209_task_depends_on.down,
    name: '20261209_225209_task_depends_on',
  },
  {
    up: migration_20261210_084407_calendar_event_description.up,
    down: migration_20261210_084407_calendar_event_description.down,
    name: '20261210_084407_calendar_event_description',
  },
  {
    up: migration_20261210_091841_project_reminders.up,
    down: migration_20261210_091841_project_reminders.down,
    name: '20261210_091841_project_reminders',
  },
  {
    up: migration_20261210_092342_meetings.up,
    down: migration_20261210_092342_meetings.down,
    name: '20261210_092342_meetings',
  },
  {
    up: migration_20261210_095407_meeting_share.up,
    down: migration_20261210_095407_meeting_share.down,
    name: '20261210_095407_meeting_share',
  },
  {
    up: migration_20261210_115525_keep_notes.up,
    down: migration_20261210_115525_keep_notes.down,
    name: '20261210_115525_keep_notes',
  },
  {
    up: migration_20261210_185724_recurrence.up,
    down: migration_20261210_185724_recurrence.down,
    name: '20261210_185724_recurrence',
  },
  {
    up: migration_20261210_192008_whiteboards.up,
    down: migration_20261210_192008_whiteboards.down,
    name: '20261210_192008_whiteboards',
  },
  {
    up: migration_20261210_193931_note_drawing.up,
    down: migration_20261210_193931_note_drawing.down,
    name: '20261210_193931_note_drawing',
  },
  {
    up: migration_20261210_213431_whiteboard_color.up,
    down: migration_20261210_213431_whiteboard_color.down,
    name: '20261210_213431_whiteboard_color',
  },
  {
    up: migration_20261211_131629_mcp.up,
    down: migration_20261211_131629_mcp.down,
    name: '20261211_131629_mcp',
  },
  {
    up: migration_20261211_201334_personal_trash_calendar_prefs.up,
    down: migration_20261211_201334_personal_trash_calendar_prefs.down,
    name: '20261211_201334_personal_trash_calendar_prefs',
  },
  {
    up: migration_20261211_201945_mindmap_share_token.up,
    down: migration_20261211_201945_mindmap_share_token.down,
    name: '20261211_201945_mindmap_share_token',
  },
  {
    up: migration_20261211_205029_meetings_trash.up,
    down: migration_20261211_205029_meetings_trash.down,
    name: '20261211_205029_meetings_trash',
  },
  {
    up: migration_20261215_095756_mindmap_preview.up,
    down: migration_20261215_095756_mindmap_preview.down,
    name: '20261215_095756_mindmap_preview',
  },
  {
    up: migration_20261215_112918_task_cover.up,
    down: migration_20261215_112918_task_cover.down,
    name: '20261215_112918_task_cover',
  },
  {
    up: migration_20261215_114957_task_difficulty.up,
    down: migration_20261215_114957_task_difficulty.down,
    name: '20261215_114957_task_difficulty'
  },
  {
    up: migration_20261216_090000_remove_project_reminders.up,
    down: migration_20261216_090000_remove_project_reminders.down,
    name: '20261216_090000_remove_project_reminders',
  },
  {
    up: migration_20261216_120000_task_trash.up,
    down: migration_20261216_120000_task_trash.down,
    name: '20261216_120000_task_trash',
  },
  {
    up: migration_20261219_120000_task_pinned.up,
    down: migration_20261219_120000_task_pinned.down,
    name: '20261219_120000_task_pinned',
  },
  {
    up: migration_20261219_130000_remove_project_color.up,
    down: migration_20261219_130000_remove_project_color.down,
    name: '20261219_130000_remove_project_color',
  },
  {
    up: migration_20261219_150000_media_scope.up,
    down: migration_20261219_150000_media_scope.down,
    name: '20261219_150000_media_scope',
  },
];
