import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/sequelize';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Op } from 'sequelize';
import { Chapter } from '../chapters/entities/chapter.entity';
import { User } from '../iam/entities/user.entity';
import { CommunityTier, SystemRole } from '../iam/enums/roles.enum';
import { MailService } from '../../common/mail/mail.service';
import { NotificationsService } from '../notifications/services/notifications.service';
import { BroadcastsService } from '../notifications/services/broadcasts.service';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import { Event } from './entities/event.entity';
import { EventChapter } from './entities/event-chapter.entity';
import { EventGuest } from './entities/event-guest.entity';
import { EventRegistration } from './entities/event-registration.entity';
import { EventType } from './enums/event-type.enum';
import { CreateEventDto } from './dto/create-event.dto';
import { calculateMemberEventPrice, EventsService } from './events.service';

describe('EventsService', () => {
    let service: EventsService;
    let chapterFindAll: jest.SpyInstance;
    let chapterFindOne: jest.SpyInstance;

    const assignedChapterId = 'c52a184c-9441-4f37-8b2f-ef7e4f50e832';
    const event = {
        id: 'event-1',
        title: 'Chapter event',
        dateTime: new Date('2026-07-01T18:00:00.000Z'),
        type: EventType.EVENT,
        isForAllMembers: false,
        targetMembershipTiers: [],
        locations: [{ chapterId: assignedChapterId }],
    };

    const eventModel = {
        create: jest.fn(),
        findAll: jest.fn(),
        findByPk: jest.fn(),
        sequelize: { literal: (sql: string) => sql },
    };
    const eventChapterModel = { create: jest.fn(), findAll: jest.fn() };
    const eventGuestModel = { create: jest.fn() };
    const eventRegistrationModel = {
        findOne: jest.fn(),
        create: jest.fn(),
    };
    const userModel = {};
    const broadcastsService = { createSystemBroadcast: jest.fn() };

    let module: TestingModule;

    beforeEach(async () => {
        chapterFindAll = jest.spyOn(Chapter, 'findAll').mockResolvedValue([{ id: assignedChapterId } as Chapter]);
        chapterFindOne = jest.spyOn(Chapter, 'findOne').mockResolvedValue({ id: 'global-chapter-id' } as Chapter);
        eventModel.create.mockResolvedValue(event);
        eventModel.findAll.mockResolvedValue([]);
        eventModel.findByPk.mockReset();
        eventChapterModel.create.mockResolvedValue({});
        eventChapterModel.findAll.mockResolvedValue([
            { eventId: 'local-event' },
            { eventId: 'global-event' },
        ]);
        broadcastsService.createSystemBroadcast.mockResolvedValue({});
        eventRegistrationModel.findOne.mockResolvedValue(null);
        eventRegistrationModel.create.mockResolvedValue({ status: 'COMPLETED' });

        module = await Test.createTestingModule({
            providers: [
                EventsService,
                { provide: getModelToken(Event), useValue: eventModel },
                { provide: getModelToken(EventChapter), useValue: eventChapterModel },
                { provide: getModelToken(EventGuest), useValue: eventGuestModel },
                { provide: getModelToken(EventRegistration), useValue: eventRegistrationModel },
                { provide: getModelToken(User), useValue: userModel },
                { provide: MailService, useValue: {} },
                { provide: NotificationsService, useValue: {} },
                { provide: BroadcastsService, useValue: broadcastsService },
                { provide: SystemSettingsService, useValue: {} },
            ],
        }).compile();

        service = module.get(EventsService);
    });

    afterEach(async () => {
        await module.close();
        jest.restoreAllMocks();
        jest.clearAllMocks();
    });

    const createDto = (chapterId: string): CreateEventDto => ({
        title: 'Chapter event',
        description: 'A regional chapter event',
        dateTime: '2026-07-01T18:00:00.000Z',
        type: EventType.EVENT,
        isForAllMembers: false,
        locations: [{ chapterId, address: 'Online' }],
    });

    it.each([
        CommunityTier.FREE,
        CommunityTier.UBUNTU,
        CommunityTier.IMANI,
        CommunityTier.KIONGOZI,
    ])('applies the 25%% event discount to %s members', (tier) => {
        expect(calculateMemberEventPrice(100, tier, EventType.EVENT)).toBe(75);
    });

    it.each([CommunityTier.IMANI, CommunityTier.KIONGOZI])(
        'keeps workshops free for %s members',
        (tier) => {
            expect(calculateMemberEventPrice(100, tier, EventType.WORKSHOP)).toBe(0);
        },
    );

    it('allows a regional admin to create an event for an assigned chapter without user.chapterId', async () => {
        const admin = {
            id: 'regional-admin-1',
            systemRole: SystemRole.REGIONAL_ADMIN,
        } as User;

        await service.createEvent(admin, createDto(assignedChapterId));

        expect(chapterFindAll).toHaveBeenCalledWith({
            attributes: ['id'],
            where: {
                [Op.or]: [
                    { regionalManagerId: admin.id },
                    { associateRegionalDirectorId: admin.id },
                ],
            },
        });
        expect(eventChapterModel.create).toHaveBeenCalledWith({
            eventId: event.id,
            chapterId: assignedChapterId,
            address: 'Online',
        });
    });

    it('saves partner event links and optional end date/time', async () => {
        const admin = { systemRole: SystemRole.SUPERADMIN } as User;
        const endDateTime = '2026-07-01T20:00:00.000Z';

        await service.createEvent(admin, {
            ...createDto(assignedChapterId),
            isForAllMembers: true,
            type: EventType.PARTNER_EVENT,
            endDateTime,
            externalEventUrl: 'https://partner.example.com/event',
        });

        expect(eventModel.create).toHaveBeenCalledWith(expect.objectContaining({
            type: EventType.PARTNER_EVENT,
            endDateTime: new Date(endDateTime),
            externalEventUrl: 'https://partner.example.com/event',
        }));
    });

    it('rejects an event end date/time that is not after its start', async () => {
        const admin = { systemRole: SystemRole.SUPERADMIN } as User;

        await expect(service.createEvent(admin, {
            ...createDto(assignedChapterId),
            endDateTime: '2026-07-01T18:00:00.000Z',
        })).rejects.toBeInstanceOf(BadRequestException);

        expect(eventModel.create).not.toHaveBeenCalled();
    });

    it('rejects a regional admin attempting to create an event for an unassigned chapter', async () => {
        const admin = {
            id: 'regional-admin-1',
            systemRole: SystemRole.REGIONAL_ADMIN,
        } as User;

        await expect(service.createEvent(admin, createDto('another-chapter-id')))
            .rejects.toBeInstanceOf(ForbiddenException);

        expect(eventModel.create).not.toHaveBeenCalled();
    });

    it.each([CommunityTier.UBUNTU, CommunityTier.IMANI, CommunityTier.KIONGOZI])(
        'allows %s members to register for events targeting FREE members',
        async (tier) => {
            const freeEvent = {
                ...event,
                dateTime: new Date(Date.now() + 24 * 60 * 60 * 1000),
                isArchived: false,
                isForAllMembers: false,
                targetMembershipTiers: [CommunityTier.FREE],
                basePrice: 0,
            };
            eventModel.findByPk.mockResolvedValue(freeEvent);

            const result = await service.register(
                { id: 'member-1', communityTier: tier } as User,
                freeEvent.id,
                {} as never,
            );

            expect(result.registration).toEqual({ status: 'COMPLETED' });
            expect(eventRegistrationModel.create).toHaveBeenCalled();
        },
    );

    it('still prevents FREE members from registering for events requiring Ubuntu or higher', async () => {
        const paidEvent = {
            ...event,
            dateTime: new Date(Date.now() + 24 * 60 * 60 * 1000),
            isArchived: false,
            isForAllMembers: false,
            targetMembershipTiers: [CommunityTier.UBUNTU],
            basePrice: 0,
        };
        eventModel.findByPk.mockResolvedValue(paidEvent);

        await expect(service.register(
            { id: 'member-1', communityTier: CommunityTier.FREE } as User,
            paidEvent.id,
            {} as never,
        )).rejects.toBeInstanceOf(ForbiddenException);

        expect(eventRegistrationModel.create).not.toHaveBeenCalled();
    });

    it('allows registration while an event with an end time is still in progress', async () => {
        const ongoingEvent = {
            ...event,
            dateTime: new Date(Date.now() - 30 * 60 * 1000),
            endDateTime: new Date(Date.now() + 30 * 60 * 1000),
            isArchived: false,
            isForAllMembers: true,
            basePrice: 0,
        };
        eventModel.findByPk.mockResolvedValue(ongoingEvent);

        await service.register(
            { id: 'member-1', communityTier: CommunityTier.FREE } as User,
            ongoingEvent.id,
            {} as never,
        );

        expect(eventRegistrationModel.create).toHaveBeenCalledWith(expect.objectContaining({
            eventId: ongoingEvent.id,
            userId: 'member-1',
        }));
    });

    it('includes Global Chapter events when a member requests their own chapter events', async () => {
        await service.getEvents({
            id: 'member-1',
            chapterId: assignedChapterId,
            systemRole: SystemRole.COMMUNITY_MEMBER,
        } as User, true, undefined, assignedChapterId);

        expect(chapterFindOne).toHaveBeenCalledWith({
            where: { code: '1007' },
            attributes: ['id'],
        });
        expect(eventChapterModel.findAll).toHaveBeenCalledWith({
            where: { chapterId: { [Op.in]: [assignedChapterId, 'global-chapter-id'] } },
            attributes: ['eventId'],
            raw: true,
        });
        const query = eventModel.findAll.mock.calls[0][0];
        expect(query.where[Op.or]).toContainEqual({ isForAllMembers: true });
        expect(query.where[Op.or]).toContainEqual({
            id: { [Op.in]: ['local-event', 'global-event'] },
        });
        expect(query.include[0]).not.toHaveProperty('where');
    });
});
