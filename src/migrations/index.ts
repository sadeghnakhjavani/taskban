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
    name: '20261210_095407_meeting_share'
  },
];
