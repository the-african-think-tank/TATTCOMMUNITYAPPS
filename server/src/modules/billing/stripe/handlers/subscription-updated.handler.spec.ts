import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/sequelize';
import Stripe from 'stripe';
import { SubscriptionUpdatedHandler } from './subscription-updated.handler';
import { User } from '../../../iam/entities/user.entity';
import { CommunityTier } from '../../../iam/enums/roles.enum';

describe('SubscriptionUpdatedHandler', () => {
  let handler: SubscriptionUpdatedHandler;

  const user = {
    hasAutoPayEnabled: true,
    pendingTier: CommunityTier.FREE as string | null,
    subscriptionExpiresAt: null as Date | null,
    save: jest.fn().mockResolvedValue(true),
  };
  const userRepository = { findOne: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubscriptionUpdatedHandler,
        { provide: getModelToken(User), useValue: userRepository },
      ],
    }).compile();

    handler = module.get(SubscriptionUpdatedHandler);
    user.hasAutoPayEnabled = true;
    user.pendingTier = CommunityTier.FREE;
    user.subscriptionExpiresAt = null;
    user.save = jest.fn().mockResolvedValue(true);
    userRepository.findOne.mockResolvedValue(user);
  });

  afterEach(() => jest.clearAllMocks());

  it('clears a stale cancellation when Stripe confirms the subscription will renew', async () => {
    const periodEnd = Math.floor(new Date('2027-01-15T00:00:00.000Z').getTime() / 1000);
    const event = {
      data: {
        object: {
          id: 'sub-1',
          customer: 'cus-1',
          status: 'active',
          cancel_at_period_end: false,
          current_period_end: periodEnd,
        },
      },
    } as unknown as Stripe.Event;

    await handler.handle(event);

    expect(user.pendingTier).toBeNull();
    expect(user.hasAutoPayEnabled).toBe(true);
    expect(user.subscriptionExpiresAt).toEqual(new Date(periodEnd * 1000));
    expect(user.save).toHaveBeenCalledTimes(1);
  });

  it('records a Stripe cancellation as a pending free downgrade', async () => {
    user.pendingTier = CommunityTier.IMANI;
    const event = {
      data: {
        object: {
          id: 'sub-1',
          customer: 'cus-1',
          status: 'active',
          cancel_at_period_end: true,
        },
      },
    } as unknown as Stripe.Event;

    await handler.handle(event);

    expect(user.pendingTier).toBe(CommunityTier.FREE);
    expect(user.hasAutoPayEnabled).toBe(false);
    expect(user.save).toHaveBeenCalledTimes(1);
  });
});
