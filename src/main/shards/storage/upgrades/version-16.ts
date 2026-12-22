import { QueryRunner } from 'typeorm'

/**
 * Version 16 - Add table `GamePremadeRecords`
 */
export async function v16_addGamePremadeRecordsUpgrade(queryRunner: QueryRunner) {
  await queryRunner.query(`
    CREATE TABLE IF NOT EXISTS "GamePremadeRecords" (
      "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      "gameId" integer NOT NULL,
      "region" varchar NOT NULL,
      "rsoPlatformId" varchar NOT NULL,
      "source" varchar NOT NULL,
      "groupsJson" text NOT NULL,
      "updateAt" datetime NOT NULL
    )
  `)

  await queryRunner.query(`
    CREATE INDEX IF NOT EXISTS "game_premade_records_game_id_index"
    ON "GamePremadeRecords" ("gameId")
  `)

  await queryRunner.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS "game_premade_records_game_region_platform_unique"
    ON "GamePremadeRecords" ("gameId", "region", "rsoPlatformId")
  `)

  await queryRunner.query(`UPDATE Metadata SET value = json('16') WHERE key = 'version'`)
}
