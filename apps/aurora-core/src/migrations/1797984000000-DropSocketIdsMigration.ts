import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropSocketIdsMigration1797984000000 implements MigrationInterface {
  name = 'DropSocketIdsMigration1797984000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE \`audio\` DROP COLUMN \`socketIds\``);
    await queryRunner.query(`ALTER TABLE \`screen\` DROP COLUMN \`socketIds\``);
    await queryRunner.query(`ALTER TABLE \`lights_controller\` DROP COLUMN \`socketIds\``);
    await queryRunner.query(`ALTER TABLE \`lights_group\` DROP COLUMN \`socketIds\``);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE \`lights_group\` ADD \`socketIds\` varchar(255) NULL`);
    await queryRunner.query(
      `ALTER TABLE \`lights_controller\` ADD \`socketIds\` varchar(255) NULL`,
    );
    await queryRunner.query(`ALTER TABLE \`screen\` ADD \`socketIds\` varchar(255) NULL`);
    await queryRunner.query(`ALTER TABLE \`audio\` ADD \`socketIds\` varchar(255) NULL`);
  }
}
