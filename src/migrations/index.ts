import * as migration_20261207_152058_initial from './20261207_152058_initial'
import * as migration_20261207_153921_self_registration_guest from './20261207_153921_self_registration_guest'
import * as migration_20261208_090436_project_created_by from './20261208_090436_project_created_by'
import * as migration_20261208_091745_user_pinned_projects from './20261208_091745_user_pinned_projects'
import * as migration_20261208_093540_lists_archived from './20261208_093540_lists_archived'
import * as migration_20261208_120158_task_attachment_names from './20261208_120158_task_attachment_names'
import * as migration_20261208_142054_labels_owner_unique from './20261208_142054_labels_owner_unique'

export const migrations = [
  {
    up: migration_20261207_152058_initial.up,
    down: migration_20261207_152058_initial.down,
    name: '20261207_152058_initial',
  },
  {
    up: migration_20261207_153921_self_registration_guest.up,
    down: migration_20261207_153921_self_registration_guest.down,
    name: '20261207_153921_self_registration_guest',
  },
  {
    up: migration_20261208_090436_project_created_by.up,
    down: migration_20261208_090436_project_created_by.down,
    name: '20261208_090436_project_created_by',
  },
  {
    up: migration_20261208_091745_user_pinned_projects.up,
    down: migration_20261208_091745_user_pinned_projects.down,
    name: '20261208_091745_user_pinned_projects',
  },
  {
    up: migration_20261208_093540_lists_archived.up,
    down: migration_20261208_093540_lists_archived.down,
    name: '20261208_093540_lists_archived',
  },
  {
    up: migration_20261208_120158_task_attachment_names.up,
    down: migration_20261208_120158_task_attachment_names.down,
    name: '20261208_120158_task_attachment_names',
  },
  {
    up: migration_20261208_142054_labels_owner_unique.up,
    down: migration_20261208_142054_labels_owner_unique.down,
    name: '20261208_142054_labels_owner_unique',
  },
]
