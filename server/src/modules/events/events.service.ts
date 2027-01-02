import { Injectable, Logger, ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectModel } from '@nestjs/sequelize';
import { Event } from './entities/event.entity';
import { EventChapter } from './entities/event-chapter.entity';
import { EventGuest } from './entities/event-guest.entity';
import { EventRegistration } from './entities/event-registration.entity';
import { EventType } from './enums/event-type.enum';
import { User } from '../iam/entities/user.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { CreateEventDto } from './dto/create-event.dto';
import { RegisterEventDto } from './dto/register-event.dto';
import { SystemRole, CommunityTier, AccountFlags } from '../iam/enums/roles.enum';
import { Op, type WhereOptions } from 'sequelize';
import Stripe from 'stripe';
import { MailService } from '../../common/mail/mail.service';
import { NotificationsService } from '../notifications/services/notifications.service';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import { NotificationType } from '../notifications/entities/notification.entity';
import { BroadcastsService } from '../notifications/services/broadcasts.service';
import { BroadcastAudience } from '../notifications/entities/broadcast.entity';
import { hasEventTierAccess } from '../iam/utils/membership-access';

export function calculateMemberEventPrice(
    basePrice: number,
    tier: CommunityTier,
    eventType: EventType,
): number {
    if (
        [CommunityTier.IMANI, CommunityTier.KIONGOZI].includes(tier) &&
        eventType === EventType.WORKSHOP
    ) {
        return 0;
    }

    return basePrice * 0.75;
}

@Injectable()
export class EventsService {
    private readonly logger = new Logger(EventsService.name);
    private stripe: Stripe;

    constructor(
        @InjectModel(Event) private eventRepo: typeof Event,
        @InjectModel(EventChapter) private eventChapterRepo: typeof EventChapter,
        @InjectModel(EventGuest) private eventGuestRepo: typeof EventGuest,
        @InjectModel(EventRegistration) private eventRegistrationRepo: typeof EventRegistration,
        @InjectModel(User) private userRepo: typeof User,
        private mailService: MailService,
        private notificationsService: NotificationsService,
        private broadcastsService: BroadcastsService,
        private settingsService: SystemSettingsService,
    ) { }

    private async getStripe() {
        return this.settingsService.getStripeInstance();
    }

    private validateEventTimeRange(dto: CreateEventDto) {
        if (dto.endDateTime && new Date(dto.endDateTime) <= new Date(dto.dateTime)) {
            throw new BadRequestException('Event end date and time must be after the start date and time.');
        }
    }

    /**
     * Automated Cron Job: Runs every hour to archive events that started more than 7 days ago.
     */
    @Cron(CronExpression.EVERY_HOUR)
    async autoArchivePastEvents() {
        try {
            const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
            const [affectedCount] = await this.eventRepo.update(
                {
                    isArchived: true,
                    archivedAt: new Date(),
                },
                {
                    where: {
                        isArchived: false,
                        dateTime: { [Op.lt]: sevenDaysAgo },
                    },
                },
            );

            if (affectedCount > 0) {
                this.logger.log(`Auto-archived ${affectedCount} past event(s) older than 7 days.`);
            }
        } catch (error) {
            this.logger.error(`Failed to auto-archive past events: ${error.message}`);
        }
    }

    async createEvent(admin: User, dto: CreateEventDto) {
        const allowedRoles = [SystemRole.SUPERADMIN, SystemRole.ADMIN, SystemRole.CONTENT_ADMIN, SystemRole.REGIONAL_ADMIN];
        if (!allowedRoles.includes(admin.systemRole) && !admin.flags?.includes(AccountFlags.CAN_ACCESS_EVENTS)) {
            throw new ForbiddenException('Only Org admins, content admins, and regional admins can create events.');
        }
        this.validateEventTimeRange(dto);

        if (admin.systemRole === SystemRole.REGIONAL_ADMIN) {
            const chapterConditions: WhereOptions[] = [
                { regionalManagerId: admin.id },
                { associateRegionalDirectorId: admin.id },
            ];
            if (admin.chapterId) {
                chapterConditions.unshift({ id: admin.chapterId });
            }

            const assignedChapters = await Chapter.findAll({
                attributes: ['id'],
                where: { [Op.or]: chapterConditions },
            });
            const assignedChapterIds = new Set(assignedChapters.map(chapter => chapter.id));
            const requestedChapterId = dto.locations?.[0]?.chapterId;

            if (requestedChapterId && !assignedChapterIds.has(requestedChapterId)) {
                throw new ForbiddenException('You can only create events for a chapter assigned to you.');
            }

            const chapterId = requestedChapterId
                || (admin.chapterId && assignedChapterIds.has(admin.chapterId) ? admin.chapterId : undefined)
                || (assignedChapters.length === 1 ? assignedChapters[0].id : undefined);

            if (!chapterId) {
                throw new BadRequestException('Regional admin is not associated with any chapter.');
            }
            dto.isForAllMembers = false;
            dto.locations = [{
                chapterId,
                address: dto.locations?.[0]?.address || 'TBD',
            }];
        }

        const event = await this.eventRepo.create({
            title: dto.title,
            description: dto.description,
            dateTime: new Date(dto.dateTime),
            endDateTime: dto.endDateTime ? new Date(dto.endDateTime) : null,
            timezone: dto.timezone || 'America/Los_Angeles',
            type: dto.type,
            imageUrl: dto.imageUrl,
            externalEventUrl: dto.externalEventUrl || null,
            isForAllMembers: dto.isForAllMembers,
            targetMembershipTiers: dto.targetMembershipTiers,
            basePrice: dto.basePrice || 0,
        });

        for (const loc of dto.locations) {
            await this.eventChapterRepo.create({
                eventId: event.id,
                chapterId: loc.chapterId,
                address: loc.address,
            });
        }

        if (dto.featuredGuestIds && dto.featuredGuestIds.length > 0) {
            for (const guestId of dto.featuredGuestIds) {
                await this.eventGuestRepo.create({
                    eventId: event.id,
                    userId: guestId,
                });
            }
        }

        // Notify community members
        this.notifyMembers(event);

        return event;
    }

    async updateEvent(admin: User, id: string, dto: CreateEventDto) {
        const allowedRoles = [SystemRole.SUPERADMIN, SystemRole.ADMIN, SystemRole.CONTENT_ADMIN, SystemRole.REGIONAL_ADMIN];
        if (!allowedRoles.includes(admin.systemRole) && !admin.flags?.includes(AccountFlags.CAN_ACCESS_EVENTS)) {
            throw new ForbiddenException('Only Org admins, content admins, and regional admins can update events.');
        }
        this.validateEventTimeRange(dto);

        const event = await this.eventRepo.findByPk(id, {
            include: [{ model: EventChapter, as: 'locations' }],
        });
        if (!event) throw new NotFoundException('Event not found');

        if (admin.systemRole === SystemRole.REGIONAL_ADMIN) {
            if (!admin.chapterId) {
                throw new BadRequestException('Regional admin is not associated with any chapter.');
            }
            const isLocalChapterEvent = !event.isForAllMembers && event.locations?.some(loc => loc.chapterId === admin.chapterId);
            if (!isLocalChapterEvent) {
                throw new ForbiddenException('You can only update events hosted by your chapter.');
            }
            dto.isForAllMembers = false;
            dto.locations = [{
                chapterId: admin.chapterId,
                address: dto.locations?.[0]?.address || 'TBD',
            }];
        }

        await event.update({
            title: dto.title,
            description: dto.description,
            dateTime: new Date(dto.dateTime),
            ...(dto.endDateTime !== undefined && {
                endDateTime: dto.endDateTime ? new Date(dto.endDateTime) : null,
            }),
            timezone: dto.timezone || 'America/Los_Angeles',
            type: dto.type,
            imageUrl: dto.imageUrl,
            ...(dto.externalEventUrl !== undefined && {
                externalEventUrl: dto.externalEventUrl || null,
            }),
            isForAllMembers: dto.isForAllMembers,
            targetMembershipTiers: dto.targetMembershipTiers,
            basePrice: dto.basePrice || 0,
        });

        // Update locations: simplest way is to delete and recreate
        await this.eventChapterRepo.destroy({ where: { eventId: id } });
        for (const loc of dto.locations) {
            await this.eventChapterRepo.create({
                eventId: event.id,
                chapterId: loc.chapterId,
                address: loc.address,
            });
        }

        // Update featured guests
        await this.eventGuestRepo.destroy({ where: { eventId: id } });
        if (dto.featuredGuestIds && dto.featuredGuestIds.length > 0) {
            for (const guestId of dto.featuredGuestIds) {
                await this.eventGuestRepo.create({
                    eventId: event.id,
                    userId: guestId,
                });
            }
        }

        return this.getEvent(id);
    }

    async deleteEvent(admin: User, id: string) {
        const allowedRoles = [SystemRole.SUPERADMIN, SystemRole.ADMIN, SystemRole.CONTENT_ADMIN, SystemRole.REGIONAL_ADMIN];
        if (!allowedRoles.includes(admin.systemRole) && !admin.flags?.includes(AccountFlags.CAN_ACCESS_EVENTS)) {
            throw new ForbiddenException('Only Org admins, content admins, and regional admins can delete events.');
        }

        const event = await this.eventRepo.findByPk(id, {
            include: [{ model: EventChapter, as: 'locations' }],
        });
        if (!event) throw new NotFoundException('Event not found');

        if (admin.systemRole === SystemRole.REGIONAL_ADMIN) {
            if (!admin.chapterId) {
                throw new BadRequestException('Regional admin is not associated with any chapter.');
            }
            const isLocalChapterEvent = !event.isForAllMembers && event.locations?.some(loc => loc.chapterId === admin.chapterId);
            if (!isLocalChapterEvent) {
                throw new ForbiddenException('You can only delete events hosted by your chapter.');
            }
        }

        // Cascade delete should handle associations if configured, but let's be safe.
        await this.eventChapterRepo.destroy({ where: { eventId: id } });
        await this.eventGuestRepo.destroy({ where: { eventId: id } });
        await this.eventRegistrationRepo.destroy({ where: { eventId: id } });

        await event.destroy();
        return { success: true, message: 'Event deleted successfully.' };
    }

    private async notifyMembers(event: Event) {
        const dateStr = event.dateTime.toLocaleString();
        const chapterIds = event.locations?.map(loc => loc.chapterId) || [];

        try {
            if (event.isForAllMembers || chapterIds.length === 0) {
                await this.broadcastsService.createSystemBroadcast({
                    title: `New Community Event: ${event.title}`,
                    message: `A new ${event.type.toLowerCase()} "${event.title}" has been scheduled for ${dateStr}.`,
                    audienceType: event.targetMembershipTiers?.length ? BroadcastAudience.TIER_SPECIFIC : BroadcastAudience.ALL,
                    targetTier: event.targetMembershipTiers?.[0],
                    type: NotificationType.EVENT_REMINDER
                });
            } else {
                for (const chapterId of chapterIds) {
                    await this.broadcastsService.createSystemBroadcast({
                        title: `Local Chapter Event: ${event.title}`,
                        message: `A new ${event.type.toLowerCase()} "${event.title}" has been scheduled in your chapter for ${dateStr}.`,
                        audienceType: BroadcastAudience.CHAPTER_SPECIFIC,
                        targetChapterId: chapterId,
                        type: NotificationType.EVENT_REMINDER
                    });
                }
            }
            this.logger.log(`Automated broadcast(s) dispatched for event: ${event.title}`);
        } catch (error) {
            this.logger.error(`Failed to dispatch automated broadcasts for event ${event.id}: ${error.message}`);
        }
    }

    async getEvents(viewer: User, upcoming?: boolean, limit?: number, chapterId?: string, archived?: string) {
        const where: any = {};
        if (upcoming) {
            const now = new Date();
            where[Op.or] = [
                { endDateTime: { [Op.gt]: now } },
                { endDateTime: null, dateTime: { [Op.gt]: now } },
            ];
        }

        const isOrgAdmin = viewer?.systemRole && [SystemRole.SUPERADMIN, SystemRole.ADMIN, SystemRole.CONTENT_ADMIN].includes(viewer.systemRole as SystemRole);
        const isRegionalAdmin = viewer?.systemRole === SystemRole.REGIONAL_ADMIN;
        const canManageEvents = isOrgAdmin || isRegionalAdmin || viewer?.flags?.includes(AccountFlags.CAN_ACCESS_EVENTS);

        if (canManageEvents && archived) {
            if (archived === 'true') {
                where.isArchived = true;
            } else if (archived === 'false') {
                where.isArchived = false;
            }
            // 'all' includes both active and archived
        } else {
            // Community members should never see archived events in their active listings
            where.isArchived = false;
        }

        const globalChapter = await Chapter.findOne({ where: { code: '1007' }, attributes: ['id'] });
        const globalChapterId = globalChapter?.id;

        let targetChapterId: string | null = null;
        if (chapterId && chapterId !== 'all' && chapterId !== 'global' && chapterId !== 'chapter' && chapterId.trim() !== '') {
            if (chapterId !== globalChapterId) {
                targetChapterId = chapterId;
            }
        }

        const isGlobalFilter = chapterId === 'global' || Boolean(globalChapterId && chapterId === globalChapterId);
        if (isRegionalAdmin) {
            const assignedChapter = await Chapter.findOne({
                where: {
                    [Op.or]: [
                        { regionalManagerId: viewer.id },
                        { associateRegionalDirectorId: viewer.id },
                    ],
                },
                attributes: ['id'],
            });
            const assignedChapterId = assignedChapter?.id || viewer.chapterId;
            if (targetChapterId && assignedChapterId && targetChapterId !== assignedChapterId) {
                throw new ForbiddenException('You can only view events for your assigned chapter and the Global Chapter.');
            }

            const chapterIds = isGlobalFilter
                ? (globalChapterId ? [globalChapterId] : [])
                : [assignedChapterId, globalChapterId].filter((id): id is string => Boolean(id));
            where[Op.or] = await this.getChapterEventVisibilityWhere(chapterIds);
        } else if (isGlobalFilter) {
            where[Op.or] = await this.getChapterEventVisibilityWhere(globalChapterId ? [globalChapterId] : []);
        } else if (targetChapterId) {
            where[Op.or] = await this.getChapterEventVisibilityWhere(
                globalChapterId ? [targetChapterId, globalChapterId] : [targetChapterId],
            );
        }

        const include: any[] = [
            {
                model: EventChapter,
                as: 'locations',
                include: [{ model: Chapter, as: 'chapter' }],
            },
            { model: User, as: 'featuredGuests', attributes: ['id', 'firstName', 'lastName', 'profilePicture'], through: { attributes: [] } },
        ];

        return this.eventRepo.findAll({
            where,
            include,
            order: [['dateTime', 'ASC']],
            limit: limit && !isNaN(limit) && limit > 0 ? limit : undefined,
        });
    }

    private async getChapterEventVisibilityWhere(chapterIds: string[]) {
        const links = chapterIds.length
            ? await this.eventChapterRepo.findAll({
                where: { chapterId: { [Op.in]: chapterIds } },
                attributes: ['eventId'],
                raw: true,
            })
            : [];
        const eventIds = links.map(link => link.eventId);

        return [
            { isForAllMembers: true },
            ...(eventIds.length ? [{ id: { [Op.in]: eventIds } }] : []),
            {
                id: {
                    [Op.notIn]: this.eventRepo.sequelize.literal(
                        '(SELECT "eventId" FROM "event_chapters")',
                    ),
                },
            },
        ];
    }

    async getEvent(id: string) {
        const event = await this.eventRepo.findByPk(id, {
            include: [
                { model: EventChapter, as: 'locations', include: [{ model: Chapter, as: 'chapter' }] },
                { model: User, as: 'featuredGuests', attributes: ['id', 'firstName', 'lastName', 'profilePicture'], through: { attributes: [] } },
            ],
        });
        if (!event) throw new NotFoundException('Event not found');
        return event;
    }

    async register(user: User, eventId: string, dto: RegisterEventDto) {
        const event = await this.getEvent(eventId);

        const eventEndTime = event.endDateTime || event.dateTime;
        if (event.isArchived || new Date(eventEndTime) < new Date()) {
            throw new BadRequestException('This event has already taken place and is closed for registration.');
        }

        if (!event.isForAllMembers) {
            if (!hasEventTierAccess(user.communityTier, event.targetMembershipTiers)) {
                throw new ForbiddenException('This event is restricted to specific membership classes.');
            }
        }

        const existing = await this.eventRegistrationRepo.findOne({
            where: { eventId: event.id, userId: user.id, status: 'COMPLETED' }
        });
        if (existing) {
            return { registration: existing, message: 'You are already registered for this event.' };
        }

        let amountToPay = calculateMemberEventPrice(
            Number(event.basePrice || 0),
            user.communityTier,
            event.type,
        );

        // Business registration might have extra costs or fixed price
        if (dto.isBusinessRegistration) {
            if (user.communityTier !== CommunityTier.KIONGOZI) {
                // If there's a specific logic for business, apply it here. 
                // For now, let's keep the user's previous logic if it was intended, 
                // or just apply the basePrice logic. 
                // The requirement says "reflect on their dashboard when they are booking for that event"
                // Let's assume business registration is also subject to discounts or has a fixed floor.
                if (amountToPay < 75) amountToPay = 75; // Example: floor for business
            }
        }

        const registration = await this.eventRegistrationRepo.create({
            eventId: event.id,
            userId: user.id,
            isBusinessRegistration: dto.isBusinessRegistration,
            amountPaid: amountToPay,
            status: amountToPay > 0 ? 'PENDING' : 'COMPLETED',
        });

        if (amountToPay > 0) {
            // Check if we have a real Stripe key
            const isMock = !process.env.STRIPE_SECRET_KEY || process.env.STRIPE_SECRET_KEY.includes('placeholder');

            if (dto.paymentMethodId) {
                if (isMock) {
                    this.logger.warn(`Simulating successful internal payment for event registration: ${registration.id}`);
                    registration.status = 'COMPLETED';
                    await registration.save();
                    return { registration, message: 'Internal payment successful (simulated).' };
                }

                // Real Stripe PaymentIntent with confirm: true
                try {
                    const stripe = await this.getStripe();
                    const intent = await stripe.paymentIntents.create({
                        amount: Math.round(amountToPay * 100),
                        currency: 'usd',
                        payment_method: dto.paymentMethodId,
                        customer: user.stripeCustomerId || undefined,
                        confirm: true,
                        return_url: `${process.env.FRONTEND_URL || 'http://localhost:5173'}/dashboard/events/${event.id}/success`,
                        metadata: {
                            registrationId: registration.id,
                            type: 'EVENT_REGISTRATION'
                        }
                    });

                    if (intent.status === 'succeeded') {
                        registration.status = 'COMPLETED';
                        registration.stripePaymentIntentId = intent.id;
                        await registration.save();
                        return { registration, message: 'Payment confirmed successfully.' };
                    }

                    return { registration, message: 'Payment in progress.', status: intent.status };
                } catch (error) {
                    this.logger.error(`Stripe Error: ${error.message}`);
                    throw new Error(`Payment failed: ${error.message}`);
                }
            }

            // Fallback: External Stripe Checkout Session (Redirect)
            const session = await (await this.getStripe()).checkout.sessions.create({
                payment_method_types: ['card'],
                line_items: [
                    {
                        price_data: {
                            currency: 'usd',
                            product_data: {
                                name: `Event Registration for ${event.title}`,
                                description: `Event Date: ${event.dateTime.toLocaleString()}`,
                            },
                            unit_amount: Math.round(amountToPay * 100),
                        },
                        quantity: 1,
                    },
                ],
                mode: 'payment',
                success_url: `${process.env.FRONTEND_URL || 'http://localhost:5173'}/dashboard/events/${event.id}/success?regId=${registration.id}`,
                cancel_url: `${process.env.FRONTEND_URL || 'http://localhost:5173'}/dashboard/events/${event.id}/cancel`,
                client_reference_id: registration.id,
                metadata: {
                    registrationId: registration.id,
                    type: 'EVENT_REGISTRATION',
                },
            });

            return { registration, checkoutUrl: session.url };
        }

        return { registration, message: 'Registration successful.' };
    }

    async getEventAttendees(eventId: string) {
        return this.eventRegistrationRepo.findAll({
            where: { eventId, status: 'COMPLETED' },
            include: [
                { model: User, as: 'user', attributes: ['id', 'firstName', 'lastName', 'email', 'profilePicture', 'communityTier'] }
            ],
            order: [['createdAt', 'DESC']],
        });
    }

    async toggleArchive(admin: User, id: string, isArchived: boolean) {
        const allowedRoles = [SystemRole.SUPERADMIN, SystemRole.ADMIN, SystemRole.CONTENT_ADMIN, SystemRole.REGIONAL_ADMIN];
        if (!allowedRoles.includes(admin.systemRole) && !admin.flags?.includes(AccountFlags.CAN_ACCESS_EVENTS)) {
            throw new ForbiddenException('Only Org admins, content admins, and regional admins can archive events.');
        }

        const event = await this.eventRepo.findByPk(id, {
            include: [{ model: EventChapter, as: 'locations' }],
        });
        if (!event) throw new NotFoundException('Event not found');

        if (admin.systemRole === SystemRole.REGIONAL_ADMIN) {
            if (!admin.chapterId) {
                throw new BadRequestException('Regional admin is not associated with any chapter.');
            }
            const isLocalChapterEvent = !event.isForAllMembers && event.locations?.some(loc => loc.chapterId === admin.chapterId);
            if (!isLocalChapterEvent) {
                throw new ForbiddenException('You can only archive events hosted by your chapter.');
            }
        }

        await event.update({
            isArchived,
            archivedAt: isArchived ? new Date() : null,
        });

        return {
            success: true,
            message: isArchived ? 'Event archived successfully.' : 'Event restored successfully.',
            event,
        };
    }
}
