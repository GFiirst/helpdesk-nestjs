import { MigrationInterface, QueryRunner } from 'typeorm';

export class ExtendTicketAttachments1796227200001 implements MigrationInterface {
  name = 'ExtendTicketAttachments1796227200001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "ticket_attachment" ADD "extension" varchar(20), ADD "updatedAt" timestamptz, ADD "deletedAt" timestamptz',
    );
    await queryRunner.query(`
      UPDATE "ticket_attachment"
      SET "extension" = COALESCE(lower(substring("originalName" from '[^/]+[.]([A-Za-z0-9]{1,20})$')), ''),
          "updatedAt" = "createdAt"
    `);
    await queryRunner.query(
      'ALTER TABLE "ticket_attachment" ALTER COLUMN "extension" SET NOT NULL, ALTER COLUMN "updatedAt" SET NOT NULL, ALTER COLUMN "updatedAt" SET DEFAULT now()',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "ticket_attachment" DROP COLUMN "deletedAt", DROP COLUMN "updatedAt", DROP COLUMN "extension"');
  }
}
