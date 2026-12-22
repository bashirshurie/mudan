import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Favorites1797970000000 implements MigrationInterface {
    async up(q: QueryRunner) {
        await q.query(`CREATE TABLE mudan_favorite (
            "customerId" integer NOT NULL REFERENCES customer(id) ON DELETE CASCADE,
            "channelId" integer NOT NULL REFERENCES channel(id) ON DELETE CASCADE,
            "productId" integer NOT NULL REFERENCES product(id) ON DELETE CASCADE,
            "variantId" integer REFERENCES product_variant(id) ON DELETE SET NULL,
            "createdAt" timestamp NOT NULL DEFAULT now(),
            "updatedAt" timestamp NOT NULL DEFAULT now(),
            PRIMARY KEY ("customerId", "channelId", "productId")
        )`);
    }

    async down() {
        throw new Error('Roll back the application only. Retain the Favorites table and its migration record.');
    }
}
