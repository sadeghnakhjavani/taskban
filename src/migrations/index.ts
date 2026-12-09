import * as migration_20261209_125519_initial from './20261209_125519_initial';
import * as migration_20261209_151613_comments_replies_files from './20261209_151613_comments_replies_files';

export const migrations = [
  {
    up: migration_20261209_125519_initial.up,
    down: migration_20261209_125519_initial.down,
    name: '20261209_125519_initial',
  },
  {
    up: migration_20261209_151613_comments_replies_files.up,
    down: migration_20261209_151613_comments_replies_files.down,
    name: '20261209_151613_comments_replies_files'
  },
];
