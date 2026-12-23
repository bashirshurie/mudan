import { bootstrap, runMigrations } from '@vendure/core';
import { config } from './vendure-config';
import { verifyLocalDatabase } from './local-database';

export const startup = verifyLocalDatabase(config, true)
    .then(() => runMigrations(config))
    .then(() => verifyLocalDatabase(config))
    .then(() => bootstrap(config))
    .catch(err => {
        console.error(err);
        process.exitCode = 1;
    });
