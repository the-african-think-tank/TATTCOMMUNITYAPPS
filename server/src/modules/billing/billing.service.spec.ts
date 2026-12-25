import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/sequelize';
import { BillingService } from './billing.service';
import { User } from '../iam/entities/user.entity';
import { EventRegistration } from '../events/entities/event-registration.entity';
import { MembershipPlan } from '../membership/entities/membership-plan.entity';
import { Discount } from '../membership/entities/discount.entity';
import { FinancialTransaction } from '../revenue/entities/financial-transaction.entity';
import { Order } from '../store/entities/order.entity';
import { MailService } from '../../common/mail/mail.service';
import { NotificationsService } from '../notifications/services/notifications.service';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import { StripeClientService } from './stripe/services/stripe-client.service';
import { BillingTransactionService } from './services/billing-transaction.service';
import { CommunityTier } from '../iam/enums/roles.enum';

describe('BillingService subscription state', () => {
  let service: BillingService;

  const user = {
    id: 'user-1',
    email: 'member@example.com',
    firstName: 'Member',
    stripeCustomerId: 'cus_member',
    communityTier: CommunityTier.UBUNTU,
    subscriptionExpiresAt: new Date('2027-01-01T00:00:00.000Z'),
    pendingTier: null as string | null,
    hasAutoPayEnabled: true,
    save: jest.fn().mockResolvedValue(true),
  };

  const userRepository = {
    findByPk: jest.fn(),
    findOne: jest.fn(),
    findAll: jest.fn(),
  };

  const stripe = {
    subscriptions: {
      list: jest.fn(),
      update: jest.fn(),
    },
  };

  const stripeClient = {
    isKeyConfigured: jest.fn().mockReturnValue(true),
    getClient: jest.fn().mockResolvedValue(stripe),
  };

  const settingsService = {
    getRawValue: jest.fn().mockResolvedValue('sk_test_configured'),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BillingService,
        { provide: getModelToken(User), useValue: userRepository },
        { provide: getModelToken(EventRegistration), useValue: {} },
        { provide: getModelToken(MembershipPlan), useValue: {} },
        { provide: getModelToken(Discount), useValue: {} },
        { provide: getModelToken(FinancialTransaction), useValue: {} },
        { provide: getModelToken(Order), useValue: {} },
        { provide: MailService, useValue: {} },
        { provide: NotificationsService, useValue: {} },
        { provide: SystemSettingsService, useValue: settingsService },
        { provide: StripeClientService, useValue: stripeClient },
        { provide: BillingTransactionService, useValue: {} },
      ],
    }).compile();

    service = module.get(BillingService);
    Object.assign(user, {
      pendingTier: null,
      hasAutoPayEnabled: true,
      save: jest.fn().mockResolvedValue(true),
    });
    userRepository.findByPk.mockResolvedValue(user);
    stripe.subscriptions.list.mockResolvedValue({ data: [{ id: 'sub-1' }] });
    stripe.subscriptions.update.mockResolvedValue({ id: 'sub-1' });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('does not mark a cancellation locally when Stripe rejects it', async () => {
    stripe.subscriptions.update.mockRejectedValue(new Error('Stripe unavailable'));

    await expect(service.cancelSubscription('user-1')).rejects.toThrow(BadRequestException);

    expect(user.hasAutoPayEnabled).toBe(true);
    expect(user.pendingTier).toBeNull();
    expect(user.save).not.toHaveBeenCalled();
  });

  it('does not report a cancellation when no active Stripe subscription exists', async () => {
    stripe.subscriptions.list.mockResolvedValue({ data: [] });

    await expect(service.cancelSubscription('user-1')).rejects.toThrow(BadRequestException);

    expect(user.save).not.toHaveBeenCalled();
  });

  it('schedules cancellation in Stripe before recording the pending free downgrade', async () => {
    await service.cancelSubscription('user-1');

    expect(stripe.subscriptions.update).toHaveBeenCalledWith('sub-1', { cancel_at_period_end: true });
    expect(user.hasAutoPayEnabled).toBe(false);
    expect(user.pendingTier).toBe(CommunityTier.FREE);
    expect(user.save).toHaveBeenCalledTimes(1);
  });

  it('preserves a scheduled paid-tier downgrade when auto-pay is re-enabled', async () => {
    user.pendingTier = CommunityTier.IMANI;

    await service.toggleAutoPay('user-1', true);

    expect(stripe.subscriptions.update).toHaveBeenCalledWith('sub-1', { cancel_at_period_end: false });
    expect(user.pendingTier).toBe(CommunityTier.IMANI);
    expect(user.hasAutoPayEnabled).toBe(true);
  });
});
