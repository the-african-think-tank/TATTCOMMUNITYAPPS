import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/sequelize';
import Stripe from 'stripe';
import { InvoicePaymentSucceededHandler } from './invoice-payment-succeeded.handler';
import { User } from '../../../iam/entities/user.entity';
import { StripeClientService } from '../services/stripe-client.service';
import { BillingTransactionService } from '../../services/billing-transaction.service';
import { NotificationsService } from '../../../notifications/services/notifications.service';
import { CommunityTier } from '../../../iam/enums/roles.enum';

describe('InvoicePaymentSucceededHandler', () => {
  let handler: InvoicePaymentSucceededHandler;

  const user = {
    id: 'user-1',
    email: 'member@example.com',
    communityTier: CommunityTier.UBUNTU,
    stripeCustomerId: 'cus-1',
    hasAutoPayEnabled: false,
    pendingTier: CommunityTier.FREE as string | null,
    subscriptionExpiresAt: null as Date | null,
    chapterId: null,
    save: jest.fn().mockResolvedValue(true),
  };
  const userRepository = { findOne: jest.fn() };
  const subscription = {
    current_period_end: 1_800_000_000,
    cancel_at_period_end: false,
  };
  const stripeClient = {
    getClient: jest.fn().mockResolvedValue({
      subscriptions: { retrieve: jest.fn().mockResolvedValue(subscription) },
    }),
  };
  const transactionService = { recordTransaction: jest.fn().mockResolvedValue(undefined) };
  const notificationsService = { create: jest.fn().mockResolvedValue(undefined) };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvoicePaymentSucceededHandler,
        { provide: getModelToken(User), useValue: userRepository },
        { provide: StripeClientService, useValue: stripeClient },
        { provide: BillingTransactionService, useValue: transactionService },
        { provide: NotificationsService, useValue: notificationsService },
      ],
    }).compile();

    handler = module.get(InvoicePaymentSucceededHandler);
    user.hasAutoPayEnabled = false;
    user.pendingTier = CommunityTier.FREE;
    user.subscriptionExpiresAt = null;
    user.save = jest.fn().mockResolvedValue(true);
    userRepository.findOne.mockResolvedValue(user);
    (stripeClient.getClient as jest.Mock).mockResolvedValue({
      subscriptions: { retrieve: jest.fn().mockResolvedValue(subscription) },
    });
  });

  afterEach(() => jest.clearAllMocks());

  it('clears stale cancellation state after a successful automatic renewal', async () => {
    const event = {
      data: {
        object: {
          id: 'in-1',
          customer: 'cus-1',
          subscription: 'sub-1',
          payment_intent: 'pi-1',
          amount_paid: 1000,
          currency: 'usd',
        },
      },
    } as unknown as Stripe.Event;

    await handler.handle(event);

    expect(user.pendingTier).toBeNull();
    expect(user.hasAutoPayEnabled).toBe(true);
    expect(user.subscriptionExpiresAt).toEqual(new Date(subscription.current_period_end * 1000));
    expect(transactionService.recordTransaction).toHaveBeenCalledTimes(1);
    expect(notificationsService.create).toHaveBeenCalledTimes(1);
  });

  it('preserves a cancellation when the paid invoice belongs to a subscription ending at period end', async () => {
    const endingSubscription = { ...subscription, cancel_at_period_end: true };
    (stripeClient.getClient as jest.Mock).mockResolvedValue({
      subscriptions: { retrieve: jest.fn().mockResolvedValue(endingSubscription) },
    });
    const event = {
      data: {
        object: {
          id: 'in-2',
          customer: 'cus-1',
          subscription: 'sub-1',
          payment_intent: 'pi-2',
          amount_paid: 1000,
          currency: 'usd',
        },
      },
    } as unknown as Stripe.Event;

    await handler.handle(event);

    expect(user.pendingTier).toBe(CommunityTier.FREE);
    expect(user.hasAutoPayEnabled).toBe(false);
  });
});
