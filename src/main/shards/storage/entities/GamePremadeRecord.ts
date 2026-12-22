import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm'

/**
 * 记录某局游戏的预组队（开黑）信息，来源可能是实时对局官方数据或历史战绩推断
 */
@Entity('GamePremadeRecords')
@Index('game_premade_records_game_region_platform_unique', ['gameId', 'region', 'rsoPlatformId'], {
  unique: true
})
export class GamePremadeRecord {
  @PrimaryGeneratedColumn()
  id: number

  @Column({ type: 'integer', nullable: false })
  @Index('game_premade_records_game_id_index')
  gameId: number

  @Column({ type: 'varchar', nullable: false })
  region: string

  @Column({ type: 'varchar', nullable: false })
  rsoPlatformId: string

  /**
   * 'official' | 'inferred'
   */
  @Column({ type: 'varchar', nullable: false })
  source: string

  /**
   * JSON string of string[][], each inner array is a premade group's puuids
   */
  @Column({ type: 'text', nullable: false })
  groupsJson: string

  @Column({ type: 'datetime', nullable: false })
  updateAt: Date
}
