import {MigrationInterface, QueryRunner} from "typeorm";

export class Catalog1797854759868 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<any> {
        await queryRunner.query(`ALTER TABLE "product_option" ADD "customFieldsSwatch" character varying(255)`, undefined);
        await queryRunner.query(`ALTER TABLE "product" ADD "customFieldsFabric" character varying(255)`, undefined);
        await queryRunner.query(`ALTER TABLE "product" ADD "customFieldsCare" text`, undefined);
        await queryRunner.query(`ALTER TABLE "product" ADD "customFieldsDimensions" character varying(255)`, undefined);
        await queryRunner.query(`ALTER TABLE "product" ADD "customFieldsImagealt" character varying(255)`, undefined);
        await queryRunner.query(`ALTER TABLE "product" ADD "customFieldsShowncolor" character varying(255)`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<any> {
        await queryRunner.query(`ALTER TABLE "product" DROP COLUMN "customFieldsShowncolor"`, undefined);
        await queryRunner.query(`ALTER TABLE "product" DROP COLUMN "customFieldsImagealt"`, undefined);
        await queryRunner.query(`ALTER TABLE "product" DROP COLUMN "customFieldsDimensions"`, undefined);
        await queryRunner.query(`ALTER TABLE "product" DROP COLUMN "customFieldsCare"`, undefined);
        await queryRunner.query(`ALTER TABLE "product" DROP COLUMN "customFieldsFabric"`, undefined);
        await queryRunner.query(`ALTER TABLE "product_option" DROP COLUMN "customFieldsSwatch"`, undefined);
   }

}
