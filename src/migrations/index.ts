import * as migration_20261209_125519_initial from './20261209_125519_initial';

export const migrations = [
  {
    up: migration_20261209_125519_initial.up,
    down: migration_20261209_125519_initial.down,
    name: '20261209_125519_initial'
  },
];
