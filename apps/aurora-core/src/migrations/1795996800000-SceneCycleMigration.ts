import { MigrationInterface, QueryRunner } from 'typeorm';

export class SceneCycleMigration1795996800000 implements MigrationInterface {
  name = 'SceneCycleMigration1795996800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`lights_scene\` ADD \`cycleTrigger\` varchar(255) NOT NULL DEFAULT 'time'`,
    );
    await queryRunner.query(
      `ALTER TABLE \`lights_scene\` ADD \`stepLengths\` varchar(255) NOT NULL DEFAULT '[30]'`,
    );
    await queryRunner.query(
      `ALTER TABLE \`lights_scene_effect\` ADD \`step\` int NOT NULL DEFAULT '0'`,
    );
    await queryRunner.query(
      `ALTER TABLE \`lights_scene_effect\` MODIFY \`effectName\` varchar(255) NULL`,
    );
    await queryRunner.query(`ALTER TABLE \`lights_scene_effect\` MODIFY \`effectProps\` text NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Blackout rows have no NOT NULL equivalent
    await queryRunner.query(`DELETE FROM \`lights_scene_effect\` WHERE \`effectName\` IS NULL`);
    await queryRunner.query(
      `ALTER TABLE \`lights_scene_effect\` MODIFY \`effectProps\` text NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`lights_scene_effect\` MODIFY \`effectName\` varchar(255) NOT NULL`,
    );
    await queryRunner.query(`ALTER TABLE \`lights_scene_effect\` DROP COLUMN \`step\``);
    await queryRunner.query(`ALTER TABLE \`lights_scene\` DROP COLUMN \`stepLengths\``);
    await queryRunner.query(`ALTER TABLE \`lights_scene\` DROP COLUMN \`cycleTrigger\``);
  }
}
