import { bootstrapWorker } from '@vendure/core';
import { config } from './vendure-config';
import { verifyLocalDatabase } from './local-database';

verifyLocalDatabase(config)
    .then(() => bootstrapWorker(config))
    .then(worker => worker.startJobQueue())
    .catch(err => {
        console.error(err);
        process.exitCode = 1;
    });
