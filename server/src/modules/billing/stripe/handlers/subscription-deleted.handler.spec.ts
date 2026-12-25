import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/sequelize';
import Stripe from 'stripe';
import { SubscriptionDeletedHandler } from './subscription-deleted.handler';
import { User } from '../../../iam/entities/user.entity';
import { NotificationsService } from '../../../notifications/services/notifications.service';
import { MailService } from '../../../../common/mail/mail.service';
import { StripeClientService } from '../services/stripe-client.service';
import { CommunityTier } from '../../../iam/enums/roles.enum';

describe('SubscriptionDeletedHandler', () => {
  let handler: SubscriptionDeletedHandler;

  const user = {
    id: 'user-1',
    email: 'member@example.com',
    firstName: 'Member',
    communityTier: CommunityTier.IMANI,
    subscriptionExpiresAt: new Date('2027-01-01T00:00:00.000Z'),
    pendingTier: CommunityTier.FREE as string | null,
    hasAutoPayEnabled: false,
    save: jest.fn().mockResolvedValue(true),
  };
  const userRepository = { findOne: jest.fn() };
  const notificationsService = { create: jest.fn().mockResolvedValue(undefined) };
  const mailService = { sendSubscriptionDowngradeNotice: jest.fn().mockResolvedValue(undefined) };
  const stripeClient = {
    getClient: jest.fn(),
  };
  const subscriptionsList = jest.fn();

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubscriptionDeletedHandler,
        { provide: getModelToken(User), useValue: userRepository },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: MailService, useValue: mailService },
        { provide: StripeClientService, useValue: stripeClient },
      ],
    }).compile();

    handler = module.get(SubscriptionDeletedHandler);
    user.communityTier = CommunityTier.IMANI;
    user.pendingTier = CommunityTier.FREE;
    user.hasAutoPayEnabled = false;
    user.save = jest.fn().mockResolvedValue(true);
    userRepository.findOne.mockResolvedValue(user);
    subscriptionsList.mockResolvedValue({ data: [] });
    stripeClient.getClient.mockResolvedValue({
      subscriptions: { list: subscriptionsList },
    });
  });

  afterEach(() => jest.clearAllMocks());

  const createEvent = () => ({
    data: {
      object: {
        id: 'sub-ended',
        customer: 'cus-1',
        status: 'canceled',
      } as Stripe.Subscription,
    },
  } as Stripe.Event);

  it('does not downgrade a member when another billable subscription is still active', async () => {
    subscriptionsList.mockResolvedValue({
      data: [{ id: 'sub-current', status: 'active' }],
    });

    await handler.handle(createEvent());

    expect(user.communityTier).toBe(CommunityTier.IMANI);
    expect(user.save).not.toHaveBeenCalled();
    expect(mailService.sendSubscriptionDowngradeNotice).not.toHaveBeenCalled();
  });

  it('downgrades the member after their final subscription has ended', async () => {
    await handler.handle(createEvent());

    expect(user.communityTier).toBe(CommunityTier.FREE);
    expect(user.subscriptionExpiresAt).toBeNull();
    expect(user.pendingTier).toBeNull();
    expect(user.hasAutoPayEnabled).toBe(false);
    expect(user.save).toHaveBeenCalledTimes(1);
    expect(mailService.sendSubscriptionDowngradeNotice).toHaveBeenCalledTimes(1);
  });
});
