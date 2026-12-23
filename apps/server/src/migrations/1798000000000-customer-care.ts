import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CustomerCare1798000000000 implements MigrationInterface {
    async up(q: QueryRunner) {
        await q.query(`
            CREATE TABLE mudan_follow_up (
                id serial PRIMARY KEY,
                "customerId" integer NOT NULL REFERENCES customer(id),
                "channelId" integer NOT NULL REFERENCES channel(id),
                "creatorId" integer NOT NULL REFERENCES administrator(id),
                "actorId" integer NOT NULL REFERENCES administrator(id),
                subject varchar(120) NOT NULL CHECK (btrim(subject) <> ''),
                "dueDate" date NOT NULL,
                "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
                "updatedAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
                "completedAt" timestamptz
            );
            CREATE UNIQUE INDEX mudan_unique_open ON mudan_follow_up
                ("channelId", "customerId", "dueDate", lower(subject)) WHERE "completedAt" IS NULL;
            CREATE INDEX mudan_due ON mudan_follow_up ("channelId", ("completedAt" IS NULL), "dueDate", id);

            CREATE TABLE mudan_preference_event (
                id bigserial PRIMARY KEY,
                "customerId" integer NOT NULL REFERENCES customer(id),
                "channelId" integer NOT NULL REFERENCES channel(id),
                medium varchar(8) NOT NULL CHECK (medium IN ('email','whatsapp')),
                "before" boolean,
                "after" boolean,
                "actorId" integer REFERENCES "user"(id),
                source varchar(20) NOT NULL CHECK (source IN ('profile','contact_change')),
                "noticeVersion" varchar(32) NOT NULL,
                "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
                CHECK ("before" IS DISTINCT FROM "after"),
                CHECK ((source = 'profile' AND "actorId" IS NOT NULL AND "after" IS NOT NULL)
                    OR (source = 'contact_change' AND "actorId" IS NULL AND "after" IS NULL))
            );
            CREATE INDEX mudan_latest_preference ON mudan_preference_event
                ("customerId", "channelId", medium, id DESC);

            -- Native customer edits, including confirmed email changes, share this transaction.
            -- A destination can change back later. Never revive consent to the old value.
            CREATE FUNCTION mudan_forget_destination() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                INSERT INTO mudan_preference_event
                    ("customerId","channelId",medium,"before","after",source,"noticeVersion")
                SELECT NEW.id, "channelId", medium, "after", NULL, 'contact_change', "noticeVersion"
                FROM (
                    SELECT DISTINCT ON ("channelId", medium) *
                    FROM mudan_preference_event WHERE "customerId" = NEW.id
                    ORDER BY "channelId", medium, id DESC
                ) latest
                WHERE "after" IS NOT NULL AND (
                    (medium = 'email' AND NEW."emailAddress" IS DISTINCT FROM OLD."emailAddress")
                    OR (medium = 'whatsapp' AND NEW."phoneNumber" IS DISTINCT FROM OLD."phoneNumber")
                );
                RETURN NEW;
            END $$;
            CREATE TRIGGER mudan_contact_changed AFTER UPDATE OF "emailAddress","phoneNumber" ON customer
                FOR EACH ROW WHEN (OLD."emailAddress" IS DISTINCT FROM NEW."emailAddress"
                    OR OLD."phoneNumber" IS DISTINCT FROM NEW."phoneNumber")
                EXECUTE FUNCTION mudan_forget_destination();
        `);
    }

    async down(): Promise<void> {
        throw new Error('Retain customer care records and the migration entry during application rollback.');
    }
}
