import type { MigrationInterface, QueryRunner } from 'typeorm';

export class OrderContact1798400000000 implements MigrationInterface {
    async up(q: QueryRunner) {
        await q.query('ALTER TABLE "order" ADD COLUMN "customFieldsContactemail" character varying(180)');
    }

    async down(): Promise<void> {
        throw new Error('Retain order contacts and their migration record during application rollback.');
    }
}
