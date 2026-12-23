import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Campaigns1798010000000 implements MigrationInterface {
    async up(q: QueryRunner) {
        await q.query(`
            CREATE TABLE mudan_campaign (
                id serial PRIMARY KEY,
                "channelId" int NOT NULL REFERENCES channel(id),
                slug varchar(80) NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
                name varchar(100) NOT NULL, objective varchar(250) NOT NULL,
                audience varchar(16) NOT NULL, medium varchar(16) NOT NULL,
                "startsAt" timestamptz NOT NULL, "endsAt" timestamptz NOT NULL,
                CHECK ("endsAt" > "startsAt"),
                mode text NOT NULL CHECK (mode IN ('Draft','Enabled','Paused','Archived')),
                en jsonb NOT NULL, so jsonb NOT NULL, destination varchar(200) NOT NULL,
                "assetId" int REFERENCES asset(id) ON DELETE SET NULL,
                "promotionId" int REFERENCES promotion(id) ON DELETE SET NULL,
                "publicCoupon" boolean NOT NULL DEFAULT false,
                revision integer NOT NULL DEFAULT 1,
                UNIQUE ("channelId",slug), UNIQUE ("channelId",id)
            );
            -- Pending rows belong to the shop session. Placement drops all session metadata.
            CREATE TABLE mudan_campaign_link (
                "channelId" int NOT NULL, "campaignId" int NOT NULL,
                FOREIGN KEY ("channelId","campaignId") REFERENCES mudan_campaign("channelId",id),
                medium varchar(16) NOT NULL,
                "sessionId" int REFERENCES session(id) ON DELETE CASCADE,
                "selectedAt" timestamptz,
                "bagId" int REFERENCES "order"(id) ON DELETE CASCADE,
                "orderId" int UNIQUE REFERENCES "order"(id),
                UNIQUE ("sessionId","channelId"),
                CHECK (("sessionId" IS NOT NULL AND "selectedAt" IS NOT NULL AND "orderId" IS NULL)
                    OR ("orderId" IS NOT NULL AND "sessionId" IS NULL AND "selectedAt" IS NULL AND "bagId" IS NULL))
            );
            CREATE INDEX mudan_campaign_results ON mudan_campaign_link ("channelId","campaignId","orderId");
        `);
    }

    async down(): Promise<never> {
        throw new Error('Keep campaign history. Roll back the application only.');
    }
}
