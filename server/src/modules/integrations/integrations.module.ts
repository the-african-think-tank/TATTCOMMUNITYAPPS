import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { User } from '../iam/entities/user.entity';
import { OutboundJob } from './entities/outbound-job.entity';
import { OutboundQueueService } from './outbound-queue.service';
import { OutboundQueueWorker } from './outbound-queue.worker';
import { MemberIntegrationService } from './member-integration.service';
import { HubSpotClient } from './hubspot.client';
import { Ga4Client } from './ga4.client';
import { MetaCapiClient } from './meta-capi.client';

@Module({
    imports: [SequelizeModule.forFeature([User, OutboundJob])],
    providers: [
        OutboundQueueService,
        OutboundQueueWorker,
        MemberIntegrationService,
        HubSpotClient,
        Ga4Client,
        MetaCapiClient,
    ],
    exports: [MemberIntegrationService, OutboundQueueService],
})
export class IntegrationsModule {}
