import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/sequelize';
import { Broadcast, BroadcastAudience, BroadcastStatus } from '../entities/broadcast.entity';
import { Notification, NotificationType } from '../entities/notification.entity';
import { User } from '../../iam/entities/user.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { MailService } from '../../../common/mail/mail.service';
import { BroadcastsService } from './broadcasts.service';

describe('BroadcastsService', () => {
    let service: BroadcastsService;
    let module: TestingModule;

    const broadcast = {
        id: 'global-notice',
        audienceType: BroadcastAudience.CHAPTER_SPECIFIC,
        targetChapterId: 'global-chapter-id',
        type: NotificationType.SYSTEM_ANNOUNCEMENT,
        status: BroadcastStatus.SENT,
        recipientCount: 0,
        save: jest.fn(),
    };
    const broadcastRepo = { findByPk: jest.fn() };
    const userRepo = { findAll: jest.fn() };
    const notificationRepo = { create: jest.fn() };
    const chapterRepo = { findByPk: jest.fn() };

    beforeEach(async () => {
        broadcastRepo.findByPk.mockResolvedValue(broadcast);
        userRepo.findAll.mockResolvedValue([]);
        chapterRepo.findByPk.mockResolvedValue({ code: '1007' });

        module = await Test.createTestingModule({
            providers: [
                BroadcastsService,
                { provide: getModelToken(Broadcast), useValue: broadcastRepo },
                { provide: getModelToken(User), useValue: userRepo },
                { provide: getModelToken(Notification), useValue: notificationRepo },
                { provide: getModelToken(Chapter), useValue: chapterRepo },
                { provide: MailService, useValue: {} },
            ],
        }).compile();

        service = module.get(BroadcastsService);
    });

    afterEach(async () => {
        await module.close();
        jest.clearAllMocks();
    });

    it('sends Global Chapter notices to active users across chapters', async () => {
        await service.sendBroadcast(broadcast.id);

        expect(userRepo.findAll).toHaveBeenCalledWith({ where: { isActive: true } });
        expect(broadcast.save).toHaveBeenCalled();
        expect(broadcast.recipientCount).toBe(0);
    });
});
