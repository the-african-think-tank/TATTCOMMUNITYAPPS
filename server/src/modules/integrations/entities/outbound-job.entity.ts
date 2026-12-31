import { Table, Column, Model, DataType, Default, Index } from 'sequelize-typescript';

export type OutboundDestination = 'hubspot' | 'ga4' | 'meta';
export type OutboundJobStatus = 'pending' | 'processing' | 'succeeded' | 'failed' | 'dead';

@Table({
    tableName: 'outbound_jobs',
    timestamps: true,
})
export class OutboundJob extends Model<OutboundJob> {
    @Column({
        type: DataType.UUID,
        defaultValue: DataType.UUIDV4,
        primaryKey: true,
    })
    id: string;

    @Index
    @Column({
        type: DataType.UUID,
        allowNull: false,
    })
    userId: string;

    @Column({
        type: DataType.STRING,
        allowNull: false,
    })
    eventType: string;

    @Column({
        type: DataType.STRING,
        allowNull: false,
    })
    destination: OutboundDestination;

    @Column({
        type: DataType.STRING,
        allowNull: false,
        unique: true,
    })
    idempotencyKey: string;

    @Column({
        type: DataType.JSONB,
        allowNull: false,
        defaultValue: {},
    })
    payload: Record<string, unknown>;

    @Default('pending')
    @Column({
        type: DataType.STRING,
        allowNull: false,
    })
    status: OutboundJobStatus;

    @Default(0)
    @Column({
        type: DataType.INTEGER,
        allowNull: false,
    })
    attempts: number;

    @Column({
        type: DataType.DATE,
        allowNull: true,
    })
    nextAttemptAt?: Date | null;

    @Column({
        type: DataType.TEXT,
        allowNull: true,
    })
    lastError?: string | null;

    @Default(0)
    @Column({
        type: DataType.INTEGER,
        allowNull: false,
    })
    sequence: number;
}
