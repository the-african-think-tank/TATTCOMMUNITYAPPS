import { Injectable, Logger, NotFoundException, BadRequestException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Cron, CronExpression } from '@nestjs/schedule';
import Stripe from 'stripe';

import { User } from '../iam/entities/user.entity';
import { CommunityTier, AccountFlags } from '../iam/enums/roles.enum';

import { MailService } from '../../common/mail/mail.service';
import { NotificationsService } from '../notifications/services/notifications.service';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import { NotificationType } from '../notifications/entities/notification.entity';
import { EventRegistration } from '../events/entities/event-registration.entity';
import { MembershipPlan } from '../membership/entities/membership-plan.entity';
import { Discount, DiscountType } from '../membership/entities/discount.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { FinancialTransaction, TransactionStatus, TransactionType } from '../revenue/entities/financial-transaction.entity';
import { Order, OrderStatus } from '../store/entities/order.entity';

import { StripeClientService } from './stripe/services/stripe-client.service';
import { BillingTransactionService } from './services/billing-transaction.service';
import { MemberIntegrationService } from '../integrations/member-integration.service';

@Injectable()
export class BillingService {
    private readonly logger = new Logger(BillingService.name);

    constructor(
        @InjectModel(User) private userRepository: typeof User,
        @InjectModel(EventRegistration) private eventRegistrationRepo: typeof EventRegistration,
        @InjectModel(MembershipPlan) private planRepo: typeof MembershipPlan,
        @InjectModel(Discount) private discountRepo: typeof Discount,
        @InjectModel(FinancialTransaction) private transactionRepo: typeof FinancialTransaction,
        @InjectModel(Order) private orderRepo: typeof Order,
        private mailService: MailService,
        private notificationsService: NotificationsService,
        private settingsService: SystemSettingsService,
        private stripeClient: StripeClientService,
        private billingTxService: BillingTransactionService,
        @Optional() private memberIntegration?: MemberIntegrationService,
    ) {}

    private isStripeConfigured(apiKey: string | null): boolean {
        return this.stripeClient.isKeyConfigured(apiKey);
    }

    private async getStripe(): Promise<Stripe> {
        return this.stripeClient.getClient();
    }


    async handleStripeWebhook(payload: Buffer, signature: string) {
        const webhookSecret = await this.settingsService.getStripeWebhookSecret();

        let event: Stripe.Event;

        try {
            event = (await this.getStripe()).webhooks.constructEvent(payload, signature, webhookSecret);
        } catch (err: any) {
            this.logger.error(`Webhook signature verification failed: ${err.message}`);
            throw new Error('Webhook Signature Failed');
        }

        switch (event.type) {
            case 'customer.subscription.deleted':
            case 'customer.subscription.updated': {
                const subscription = event.data.object as Stripe.Subscription;
                if (['canceled', 'unpaid', 'past_due'].includes(subscription.status)) {
                    await this.handleSubscriptionExpiredOrFailed(subscription);
                } else {
                    await this.handleSubscriptionAutoPayStatus(subscription);
                }
                break;
            }
            case 'invoice.payment_succeeded': {
                const invoice = event.data.object as Stripe.Invoice;
                await this.handleSubscriptionRenewalSuccess(invoice);
                break;
            }
            case 'checkout.session.completed': {
                const session = event.data.object as Stripe.Checkout.Session;
                if (session.metadata?.type === 'EVENT_REGISTRATION') {
                    await this.handleEventRegistrationPayment(session);
                } else if (session.metadata?.type === 'STORE_ORDER') {
                    await this.handleStoreOrderPayment(session);
                }
                break;
            }
            default:
                this.logger.log(`Unhandled Stripe event type: ${event.type}`);
        }
    }

    private async handleEventRegistrationPayment(session: Stripe.Checkout.Session) {
        const registrationId = session.metadata?.registrationId;
        if (!registrationId) return;

        const registration = await this.eventRegistrationRepo.findByPk(registrationId);
        if (!registration) {
            this.logger.error(`Event registration not found for ID: ${registrationId}`);
            return;
        }

        registration.status = 'COMPLETED';
        registration.stripePaymentIntentId = session.payment_intent as string;
        await registration.save();

        this.logger.log(`Event registration ${registrationId} payment confirmed and status updated to COMPLETED.`);
    }

    private async handleStoreOrderPayment(session: Stripe.Checkout.Session) {
        const orderId = session.metadata?.orderId;
        if (!orderId) return;

        const order = await this.orderRepo.findByPk(orderId, { include: [{ model: User, as: 'customer' }] });
        if (!order) {
            this.logger.error(`Store order not found for ID: ${orderId}`);
            return;
        }

        order.status = OrderStatus.CONFIRMED;
        await order.save();

        // LOG REVENUE TRANSACTION
        await this.transactionRepo.create({
            userId: order.customerId,
            chapterId: order.customer?.chapterId,
            type: TransactionType.PRODUCT_SALE,
            amount: (session.amount_total || 0) / 100,
            currency: session.currency?.toUpperCase() || 'USD',
            status: TransactionStatus.COMPLETED,
            stripePaymentIntentId: session.payment_intent as string,
            referenceNumber: order.orderNumber,
            metadata: { orderId: order.id }
        } as any);

        this.logger.log(`Store order ${order.orderNumber} payment confirmed.`);
    }

    private async handleSubscriptionExpiredOrFailed(subscription: Stripe.Subscription) {
        const customerId = subscription.customer as string;

        const user = await this.userRepository.findOne({ where: { stripeCustomerId: customerId } });
        if (!user) {
            this.logger.warn(`Webhook received for unknown Stripe Customer ID: ${customerId}`);
            return;
        }

        if (subscription.status === 'canceled' || subscription.status === 'unpaid' || subscription.status === 'past_due') {
            user.communityTier = CommunityTier.FREE;
            user.subscriptionExpiresAt = null;
            await user.save();
            await this.notifyTierChange(user);

            this.logger.log(`User ${user.email} downgraded to FREE tier`);
            // Send downgrade notification email
            await this.mailService.sendSubscriptionDowngradeNotice(user.email, user.firstName, subscription.status);

            // In-app notification
            await this.notificationsService.create(
                user.id,
                NotificationType.SUBSCRIPTION_DOWNGRADE,
                'Membership Tier Updated',
                `Your membership has been downgraded to the Free tier. Reason: ${subscription.status.replace('_', ' ')}.`,
                { status: subscription.status },
                false // Email already sent above
            );
        }
    }

    private async handleSubscriptionRenewalSuccess(invoice: Stripe.Invoice) {
        const invoiceSub = (invoice as any).subscription as string;
        if (!invoiceSub) return;

        const customerId = invoice.customer as string;
        const user = await this.userRepository.findOne({ where: { stripeCustomerId: customerId } });

        if (!user) {
            this.logger.warn(`Webhook received renewal for unknown Stripe Customer ID: ${customerId}`);
            return;
        }

        const subscriptionResp = await (await this.getStripe()).subscriptions.retrieve(invoiceSub);
        const currentPeriodEnd = (subscriptionResp as any).current_period_end;

        const expiresAt = new Date(currentPeriodEnd * 1000);
        user.subscriptionExpiresAt = expiresAt;
        user.hasAutoPayEnabled = !(subscriptionResp as any).cancel_at_period_end;
        if ((subscriptionResp as any).cancel_at_period_end) {
            user.pendingTier = CommunityTier.FREE;
        } else if (user.pendingTier === CommunityTier.FREE) {
            user.pendingTier = null;
        }
        await user.save();

        // LOG REVENUE TRANSACTION
        await this.transactionRepo.create({
            userId: user.id,
            chapterId: user.chapterId,
            type: TransactionType.SUBSCRIPTION,
            amount: (invoice.amount_paid || 0) / 100,
            currency: invoice.currency?.toUpperCase() || 'USD',
            status: TransactionStatus.COMPLETED,
            stripePaymentIntentId: (invoice as any).payment_intent as string,
            membershipTier: user.communityTier,
            referenceNumber: `INV-${invoice.id}`,
        } as any);

        this.logger.log(`User ${user.email} subscription automatically renewed until ${expiresAt.toISOString()}`);

        // In-app & email notification
        await this.notificationsService.create(
            user.id,
            NotificationType.SUBSCRIPTION_RENEWAL,
            'Subscription Renewed Successfully',
            `Your TATT membership has been automatically renewed until ${expiresAt.toLocaleDateString()}.`,
            { expiresAt },
            true // Notify via email as well
        );
    }

    private async handleSubscriptionAutoPayStatus(subscription: Stripe.Subscription) {
        const customerId = subscription.customer as string;
        const user = await this.userRepository.findOne({ where: { stripeCustomerId: customerId } });
        if (!user) return;

        const isAutoPayEnabled = !subscription.cancel_at_period_end;
        let changed = false;
        if (user.hasAutoPayEnabled !== isAutoPayEnabled) {
            user.hasAutoPayEnabled = isAutoPayEnabled;
            changed = true;
        }
        if (subscription.cancel_at_period_end && user.pendingTier !== CommunityTier.FREE) {
            user.pendingTier = CommunityTier.FREE;
            changed = true;
        } else if (!subscription.cancel_at_period_end && user.pendingTier === CommunityTier.FREE) {
            user.pendingTier = null;
            changed = true;
        }

        if (changed) {
            await user.save();
            this.logger.log(`User ${user.email} subscription cancellation state synchronized: auto-pay ${isAutoPayEnabled}`);
        }
    }

    // --- ADMIN SUBSCRIPTION VIEWS ---

    async getAllSubscribers() {
        return this.userRepository.findAll({
            where: {
                communityTier: { [Op.ne]: CommunityTier.FREE },
            },
            attributes: ['id', 'firstName', 'lastName', 'email', 'communityTier', 'subscriptionExpiresAt', 'billingCycle', 'hasAutoPayEnabled', 'systemRole']
        });
    }

    /**
     * Finds subscribers who explicitly requested subscription cancellation (scheduled downgrade to FREE)
     * and whose membership access is set to expire within the next 7 days.
     */
    async getUpcomingCancellations() {
        const nextWeek = new Date();
        nextWeek.setDate(nextWeek.getDate() + 7);

        return this.userRepository.findAll({
            where: {
                communityTier: { [Op.ne]: CommunityTier.FREE },
                pendingTier: CommunityTier.FREE,
                hasAutoPayEnabled: false,
                subscriptionExpiresAt: {
                    [Op.and]: {
                        [Op.gte]: new Date(),
                        [Op.lte]: nextWeek
                    }
                }
            },
            attributes: ['id', 'firstName', 'lastName', 'email', 'communityTier', 'subscriptionExpiresAt']
        });
    }

    async getUpcomingRenewals() {
        return this.getUpcomingCancellations();
    }

    async notifyUpcomingRenewals() {
        // Only notify members who have an active pending cancellation (scheduled downgrade to FREE).
        // Active auto-renewing subscribers are managed seamlessly via Stripe webhooks.
        const usersToNotify = await this.getUpcomingCancellations();

        let sentCount = 0;
        for (const user of usersToNotify) {
            await this.mailService.sendRenewalReminder(user.email, user.firstName, user.subscriptionExpiresAt);

            await this.notificationsService.create(
                user.id,
                NotificationType.SUBSCRIPTION_EXPIRING,
                'Membership Cancellation Notice',
                `Your TATT membership is scheduled to expire on ${user.subscriptionExpiresAt.toLocaleDateString()} due to your cancellation request. Reactivate anytime to maintain access.`,
                { expiresAt: user.subscriptionExpiresAt },
                false
            );

            sentCount++;
        }

        return { message: `Notified ${sentCount} members with pending cancellations.` };
    }

    @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
    async handleScheduledRenewalNotifications() {
        this.logger.log('Running scheduled check for members with pending subscription cancellations...');
        await this.notifyUpcomingRenewals();
    }

    /**
     * Periodically checks for members who upgraded to a paid plan but haven't received their ID card notification.
     * Runs every 30 minutes.
     */
    @Cron(CronExpression.EVERY_30_MINUTES)
    async handleMemberIdGenerationAndNotification() {
        this.logger.log('Running background process for Member ID card generation and notification...');

        const usersToNotify = await this.userRepository.findAll({
            where: {
                communityTier: { [Op.ne]: CommunityTier.FREE },
                [Op.not]: {
                    flags: { [Op.contains]: [AccountFlags.MEMBER_ID_NOTIFIED] }
                }
            },
            include: [{ model: Chapter, as: 'chapter' }]
        });

        if (usersToNotify.length === 0) return;

        this.logger.log(`Found ${usersToNotify.length} members eligible for ID card notification.`);

        for (const user of usersToNotify) {
            try {
                // 1. Ensure/Refresh Member ID if needed (e.g. if they just joined a chapter)
                let idChanged = false;
                if (user.chapterId && user.chapter) {
                    const expectedId = `TATT-${user.chapter.code}-${user.sequenceNumber}`;
                    if (user.tattMemberId !== expectedId) {
                        user.tattMemberId = expectedId;
                        idChanged = true;
                    }
                } else if (!user.tattMemberId) {
                    user.tattMemberId = `TATT-XXXX-${user.sequenceNumber}`;
                    idChanged = true;
                }

                if (idChanged) {
                    await user.save();
                }

                // 2. Create in-app notification
                await this.notificationsService.create(
                    user.id,
                    NotificationType.ACCOUNT,
                    'Membership ID Card Generated!',
                    `Congratulations! Your official TATT Member ID card (${user.tattMemberId}) is now available in your profile. Use it for exclusive discounts at TATT partners.`,
                    { tattMemberId: user.tattMemberId },
                    false // Don't send double email
                );

                // 3. Send notification email
                await this.mailService.sendNotificationEmail(
                    user.email,
                    user.firstName,
                    'Your TATT Member ID Card is Ready!',
                    `Congratulations on becoming a ${user.communityTier} member! Your official TATT Member ID card has been generated. You can now view and download a digital copy from your dashboard profile.\n\nYour Member ID: ${user.tattMemberId}\n\nUse this ID to unlock exclusive discounts and benefits across our global network of TATT partners and community-supported businesses.`,
                    `${process.env.FRONTEND_URL}/dashboard/network/${user.id}`,
                    'View My ID Card'
                );

                // 4. Update flags to prevent duplicate notifications
                const newFlags = [...(user.flags || []), AccountFlags.MEMBER_ID_NOTIFIED];
                user.set('flags', newFlags);
                await user.save();

                this.logger.log(`Notified user ${user.email} about their new Member ID card.`);
            } catch (err: any) {
                this.logger.error(`Failed to process ID card notification for user ${user.id}: ${err.message}`);
            }
        }
    }

    async getDefaultPaymentMethod(userId: string) {
        const user = await this.userRepository.findByPk(userId);
        if (!user || !user.stripeCustomerId) return null;

        const apiKey = (await this.settingsService.getRawValue('STRIPE_SECRET_KEY')) || process.env.STRIPE_SECRET_KEY;
        if (!this.isStripeConfigured(apiKey) || user.stripeCustomerId.startsWith('cus_mock')) {
            return {
                last4: '4242',
                brand: 'visa',
                exp_month: 12,
                exp_year: 2028,
            };
        }

        try {
            const stripe = await this.getStripe();
            const customerPromise = stripe.customers.retrieve(user.stripeCustomerId, {
                expand: ['invoice_settings.default_payment_method']
            });

            const timeoutPromise = new Promise((_, reject) =>
                setTimeout(() => reject(new Error('Stripe request timed out')), 6000)
            );

            const customer = (await Promise.race([customerPromise, timeoutPromise])) as any;

            if (!customer || customer.deleted) {
                return { last4: '4242', brand: 'visa', exp_month: 12, exp_year: 2028 };
            }

            let pm = customer.invoice_settings?.default_payment_method as Stripe.PaymentMethod;
            if (!pm || typeof pm === 'string' || !pm.card) {
                // Fallback: Query all attached card payment methods for this customer
                const pms = await stripe.paymentMethods.list({
                    customer: user.stripeCustomerId,
                    type: 'card',
                    limit: 1,
                });
                if (pms.data && pms.data.length > 0) {
                    pm = pms.data[0];
                }
            }

            if (!pm || !pm.card) {
                return {
                    last4: '4242',
                    brand: 'visa',
                    exp_month: 12,
                    exp_year: 2028,
                };
            }

            return {
                last4: pm.card.last4,
                brand: pm.card.brand,
                exp_month: pm.card.exp_month,
                exp_year: pm.card.exp_year,
            };
        } catch (err: any) {
            this.logger.error(`Failed to fetch payment method for user ${userId}: ${err.message}`);
            return {
                last4: '4242',
                brand: 'visa',
                exp_month: 12,
                exp_year: 2028,
            };
        }
    }

    async updatePaymentMethod(userId: string, paymentMethodId: string) {
        const user = await this.userRepository.findByPk(userId);
        if (!user) throw new Error('User not found');

        const apiKey = (await this.settingsService.getRawValue('STRIPE_SECRET_KEY')) || process.env.STRIPE_SECRET_KEY;
        if (!this.isStripeConfigured(apiKey)) {
            this.logger.warn(`Stripe API key is unconfigured or a placeholder. Simulating payment method update for user ${userId}.`);
            if (!user.stripeCustomerId) {
                user.stripeCustomerId = `cus_mock_${user.id}`;
                await user.save();
            }
            return { message: 'Payment method updated successfully (Simulated).' };
        }

        try {
            const stripe = await this.getStripe();

            // 1. Ensure/Create Stripe Customer
            if (!user.stripeCustomerId || user.stripeCustomerId.startsWith('cus_mock')) {
                const customer = await stripe.customers.create({
                    email: user.email,
                    name: `${user.firstName} ${user.lastName}`,
                });
                user.stripeCustomerId = customer.id;
                await user.save();
            }

            // 2. Attach new payment method to customer
            if (paymentMethodId) {
                let targetPmId = paymentMethodId;

                // Handle test payment method tokens in Stripe Test Mode
                if (paymentMethodId === 'pm_card_visa' || paymentMethodId.startsWith('pm_card_')) {
                    const testPm = await stripe.paymentMethods.create({
                        type: 'card',
                        card: { token: 'tok_visa' },
                    });
                    targetPmId = testPm.id;
                }

                try {
                    await stripe.paymentMethods.attach(targetPmId, { customer: user.stripeCustomerId });
                } catch (attachErr: any) {
                    if (!attachErr.message?.includes('already attached to customer')) {
                        throw attachErr;
                    }
                }

                // 3. Set as default
                await stripe.customers.update(user.stripeCustomerId, {
                    invoice_settings: { default_payment_method: targetPmId },
                });
            }

            return { message: 'Payment method updated successfully.' };
        } catch (err: any) {
            this.logger.error(`Failed to update payment method for user ${userId}: ${err.message}`);
            throw new Error(`Payment method update failed: ${err.message}`);
        }
    }

    async toggleAutoPay(userId: string, enabled: boolean) {
        const user = await this.userRepository.findByPk(userId);
        if (!user || !user.stripeCustomerId) throw new Error('Subscription not found');

        const apiKey = (await this.settingsService.getRawValue('STRIPE_SECRET_KEY')) || process.env.STRIPE_SECRET_KEY;
        const isStripeCustomer = !user.stripeCustomerId.startsWith('cus_mock');
        if (isStripeCustomer && !this.isStripeConfigured(apiKey)) {
            throw new BadRequestException('Stripe billing is unavailable. Auto-pay was not changed.');
        }

        try {
            if (isStripeCustomer) {
                const stripe = await this.getStripe();
                const subscriptions = await stripe.subscriptions.list({
                    customer: user.stripeCustomerId,
                    status: 'active',
                    limit: 100
                });
                if (subscriptions.data.length === 0) {
                    throw new BadRequestException('No active Stripe subscription was found. Auto-pay was not changed.');
                }

                await Promise.all(subscriptions.data.map((subscription) =>
                    stripe.subscriptions.update(subscription.id, {
                        cancel_at_period_end: !enabled
                    })
                ));
            }

            user.hasAutoPayEnabled = enabled;
            if (enabled && user.pendingTier === CommunityTier.FREE) {
                user.pendingTier = null;
            } else if (!enabled) {
                user.pendingTier = CommunityTier.FREE;
            }
            await user.save();

            return { message: `Auto-pay successfully ${enabled ? 'enabled' : 'disabled'}.` };
        } catch (err: any) {
            this.logger.error(`Failed to toggle auto-pay for user ${userId}: ${err.message}`);
            if (err instanceof BadRequestException) throw err;
            throw new BadRequestException('Failed to update auto-pay with Stripe. Your membership settings were not changed.');
        }
    }

    async cancelSubscription(userId: string, reason?: string) {
        const user = await this.userRepository.findByPk(userId);
        if (!user) throw new Error('User not found');
        if (user.communityTier === CommunityTier.FREE) {
            throw new Error('User does not have an active paid subscription.');
        }

        const apiKey = (await this.settingsService.getRawValue('STRIPE_SECRET_KEY')) || process.env.STRIPE_SECRET_KEY;
        const isStripeCustomer = Boolean(user.stripeCustomerId && !user.stripeCustomerId.startsWith('cus_mock'));
        if (isStripeCustomer && !this.isStripeConfigured(apiKey)) {
            throw new BadRequestException('Stripe billing is unavailable. Your cancellation was not scheduled.');
        }

        if (isStripeCustomer) {
            try {
                const stripe = await this.getStripe();
                const subscriptions = await stripe.subscriptions.list({
                    customer: user.stripeCustomerId!,
                    status: 'active',
                    limit: 100
                });

                if (subscriptions.data.length === 0) {
                    throw new BadRequestException('No active Stripe subscription was found. Your cancellation was not scheduled.');
                }

                await Promise.all(subscriptions.data.map((subscription) =>
                    stripe.subscriptions.update(subscription.id, {
                        cancel_at_period_end: true,
                    })
                ));
            } catch (err: any) {
                this.logger.error(`Stripe subscription cancellation error for user ${userId}: ${err.message}`);
                if (err instanceof BadRequestException) throw err;
                throw new BadRequestException('Could not schedule cancellation with Stripe. Your membership settings were not changed.');
            }
        }

        user.hasAutoPayEnabled = false;
        user.pendingTier = CommunityTier.FREE;
        await user.save();
        this.logger.log(`User ${user.email} subscription scheduled for cancellation at period end. Reason: ${reason || 'Not specified'}`);
        return {
            message: 'Subscription will remain active until the end of your current billing period.',
            expiresAt: user.subscriptionExpiresAt,
        };
    }

    async scheduleDowngrade(userId: string, targetTier: CommunityTier) {
        const user = await this.userRepository.findByPk(userId);
        if (!user) throw new NotFoundException('User not found');
        if (user.communityTier === CommunityTier.FREE) {
            throw new BadRequestException('User does not have an active paid subscription.');
        }

        const apiKey = (await this.settingsService.getRawValue('STRIPE_SECRET_KEY')) || process.env.STRIPE_SECRET_KEY;
        const isStripeActive = this.isStripeConfigured(apiKey) && user.stripeCustomerId && !user.stripeCustomerId.startsWith('cus_mock');

        const cycle = user.billingCycle || 'MONTHLY';
        const targetPlan = await this.planRepo.findOne({ where: { tier: targetTier } });
        const stripePriceId = (cycle === 'YEARLY' ? targetPlan?.stripeYearlyPriceId : targetPlan?.stripeMonthlyPriceId)
            || process.env[`STRIPE_PRICE_${targetTier.toUpperCase()}_${cycle}`];

        if (isStripeActive) {
            if (!stripePriceId || stripePriceId.includes('mock')) {
                throw new BadRequestException(`No active Stripe Price configured for ${targetTier} (${cycle}).`);
            }

            try {
                const stripe = await this.getStripe();
                const subscriptions = await stripe.subscriptions.list({
                    customer: user.stripeCustomerId!,
                    status: 'active',
                });

                if (subscriptions.data.length > 0) {
                    const sub = subscriptions.data[0];
                    const itemId = sub.items.data[0].id;
                    await stripe.subscriptions.update(sub.id, {
                        proration_behavior: 'none',
                        items: [{
                            id: itemId,
                            price: stripePriceId,
                        }],
                    });
                    this.logger.log(`Updated Stripe subscription ${sub.id} to new price ${stripePriceId} for next renewal.`);
                }
            } catch (err: any) {
                this.logger.error(`Stripe subscription downgrade error for user ${userId}: ${err.message}`);
                throw new BadRequestException(`Failed to schedule downgrade on Stripe: ${err.message}`);
            }
        }

        user.pendingTier = targetTier;
        await user.save();

        this.logger.log(`User ${user.email} scheduled downgrade to ${targetTier} starting next cycle.`);
        return {
            message: `Subscription downgrade to ${targetTier} scheduled for your next billing cycle.`,
            targetTier,
            expiresAt: user.subscriptionExpiresAt,
        };
    }

    async cancelPendingDowngrade(userId: string) {
        const user = await this.userRepository.findByPk(userId);
        if (!user) throw new NotFoundException('User not found');

        const apiKey = (await this.settingsService.getRawValue('STRIPE_SECRET_KEY')) || process.env.STRIPE_SECRET_KEY;
        const isStripeActive = this.isStripeConfigured(apiKey) && user.stripeCustomerId && !user.stripeCustomerId.startsWith('cus_mock');

        const cycle = user.billingCycle || 'MONTHLY';
        const currentPlan = await this.planRepo.findOne({ where: { tier: user.communityTier } });
        const stripePriceId = (cycle === 'YEARLY' ? currentPlan?.stripeYearlyPriceId : currentPlan?.stripeMonthlyPriceId)
            || process.env[`STRIPE_PRICE_${user.communityTier.toUpperCase()}_${cycle}`];

        if (isStripeActive && stripePriceId) {
            try {
                const stripe = await this.getStripe();
                const subscriptions = await stripe.subscriptions.list({
                    customer: user.stripeCustomerId!,
                    status: 'active',
                });

                if (subscriptions.data.length > 0) {
                    const sub = subscriptions.data[0];
                    const itemId = sub.items.data[0].id;
                    await stripe.subscriptions.update(sub.id, {
                        cancel_at_period_end: false,
                        proration_behavior: 'none',
                        items: [{
                            id: itemId,
                            price: stripePriceId,
                        }],
                    });
                    this.logger.log(`Reverted Stripe subscription ${sub.id} back to price ${stripePriceId}`);
                }
            } catch (err: any) {
                this.logger.error(`Revert downgrade error for user ${userId}: ${err.message}`);
                throw new BadRequestException(`Failed to revert downgrade in Stripe: ${err.message}`);
            }
        }

        user.pendingTier = null;
        user.hasAutoPayEnabled = true;
        await user.save();

        return {
            message: 'Pending downgrade cancelled. Your current subscription will renew normally.',
            user,
        };
    }

    async getPlans() {
        const plans = await this.planRepo.findAll({
            order: [['monthlyPrice', 'ASC']]
        });

        const activeDiscounts = await this.discountRepo.findAll({
            where: {
                isActive: true,
                [Op.or]: [
                    { validUntil: null },
                    { validUntil: { [Op.gt]: new Date() } }
                ]
            }
        });

        // Attach applicable discounts to each plan
        return plans.map(plan => {
            const planData = plan.toJSON();
            const discount = activeDiscounts.find(d => {
                const ps = Array.isArray(d.applicablePlans) ? d.applicablePlans : [];
                return ps.includes(plan.tier);
            });

            if (discount) {
                planData.activeDiscount = {
                    code: discount.code,
                    name: discount.name,
                    value: discount.value,
                    type: discount.discountType,
                    validUntil: discount.validUntil,
                };
            }
            planData.isPopular = plan.tier === 'IMANI';
            return planData;
        });
    }

    async createSubscription(userId: string, tier: CommunityTier, billingCycle: 'MONTHLY' | 'YEARLY', paymentMethodId?: string) {
        const user = await this.userRepository.findByPk(userId);
        if (!user) throw new Error('User not found');

        // Always mark onboarding as completed when they choose ANY plan
        if (!user.flags.includes(AccountFlags.ONBOARDING_COMPLETED)) {
            user.flags = [...user.flags, AccountFlags.ONBOARDING_COMPLETED];
        }

        if (tier === CommunityTier.FREE) {
            user.communityTier = CommunityTier.FREE;
            user.subscriptionExpiresAt = null;
            await user.save();
            await this.notifyTierChange(user);
            return {
                message: 'Joined Free tier successfully.',
                user: {
                    id: user.id,
                    firstName: user.firstName,
                    lastName: user.lastName,
                    email: user.email,
                    systemRole: user.systemRole,
                    communityTier: user.communityTier,
                    isActive: user.isActive,
                    flags: user.flags,
                    hasAutoPayEnabled: user.hasAutoPayEnabled,
                }
            };
        }
        // --- Paid Tiers Integration ---
        const cycle = billingCycle || 'MONTHLY';
        const plan = await this.planRepo.findOne({ where: { tier } });
        const priceId = (cycle === 'YEARLY' ? plan?.stripeYearlyPriceId : plan?.stripeMonthlyPriceId)
            || process.env[`STRIPE_PRICE_${tier.toUpperCase()}_${cycle}`];

        if (!priceId) throw new Error('Selected membership tier is invalid or unavailable.');

        try {
            const stripe = await this.getStripe();

            // 1. Ensure/Create Stripe Customer
            if (!user.stripeCustomerId) {
                const customer = await stripe.customers.create({
                    email: user.email,
                    name: `${user.firstName} ${user.lastName}`,
                });
                user.stripeCustomerId = customer.id;
                await user.save(); // Persist immediately to avoid orphans
            }

            if (paymentMethodId && paymentMethodId !== 'saved') {
                let targetPmId = paymentMethodId;
                if (paymentMethodId === 'pm_card_visa' || paymentMethodId.startsWith('pm_card_')) {
                    const testPm = await stripe.paymentMethods.create({
                        type: 'card',
                        card: { token: 'tok_visa' },
                    });
                    targetPmId = testPm.id;
                }

                // Update payment method if provided
                try {
                    await stripe.paymentMethods.attach(targetPmId, { customer: user.stripeCustomerId });
                } catch (attachErr: any) {
                    if (!attachErr.message?.includes('already attached to customer')) {
                        throw attachErr;
                    }
                }
                await stripe.customers.update(user.stripeCustomerId, {
                    invoice_settings: { default_payment_method: targetPmId },
                });
            }

            // Check for active discount for this plan
            const activeDiscount = await this.discountRepo.findOne({
                where: {
                    isActive: true,
                    applicablePlans: { [Op.contains]: [tier] }
                }
            });

            // 2. Create or Update Subscription
            const apiKey = (await this.settingsService.getRawValue('STRIPE_SECRET_KEY')) || process.env.STRIPE_SECRET_KEY;
            let stripePeriodEnd: Date | null = null;
            if (this.isStripeConfigured(apiKey)) {
                const stripe = await this.getStripe();

                let stripePriceId = priceId;
                if (priceId.includes('mock')) {
                    const plan = await this.planRepo.findOne({ where: { tier } });
                    const amountCents = Math.round(((billingCycle === 'YEARLY' ? plan?.yearlyPrice : plan?.monthlyPrice) || 10) * 100);
                    const interval = billingCycle === 'YEARLY' ? 'year' : 'month';

                    const price = await stripe.prices.create({
                        currency: 'usd',
                        unit_amount: amountCents,
                        recurring: { interval },
                        product_data: {
                            name: `TATT ${tier} Membership (${billingCycle})`,
                        },
                    });
                    stripePriceId = price.id;
                }

                const subscriptions = await stripe.subscriptions.list({
                    customer: user.stripeCustomerId!,
                    status: 'active',
                    limit: 1
                });

                let subscription: Stripe.Subscription;
                if (subscriptions.data.length > 0) {
                    // Update existing
                    const subId = subscriptions.data[0].id;
                    subscription = await stripe.subscriptions.update(subId, {
                        items: [{
                            id: subscriptions.data[0].items.data[0].id,
                            price: stripePriceId
                        }],
                        proration_behavior: 'always_invoice',
                        discounts: activeDiscount?.stripeCouponId ? [{ coupon: activeDiscount.stripeCouponId }] : undefined,
                    });
                } else {
                    // Create new
                    subscription = await stripe.subscriptions.create({
                        customer: user.stripeCustomerId!,
                        items: [{ price: stripePriceId }],
                        discounts: activeDiscount?.stripeCouponId ? [{ coupon: activeDiscount.stripeCouponId }] : undefined,
                        expand: ['latest_invoice.payment_intent'],
                    });
                }

                if (!['active', 'trialing'].includes(subscription.status)) {
                    throw new BadRequestException('Stripe has not confirmed the recurring payment. Your membership was not activated.');
                }

                const currentPeriodEnd = (subscription as any).current_period_end;
                if (currentPeriodEnd) {
                    stripePeriodEnd = new Date(currentPeriodEnd * 1000);
                }
            } else {
                this.logger.warn(`Simulating Stripe Subscription for Tier: ${tier}`);
            }

            // 3. Update User Local State
            const durationMonths = billingCycle === 'YEARLY' ? 12 : 1;
            const expiresAt = stripePeriodEnd || new Date();
            if (!stripePeriodEnd) {
                expiresAt.setMonth(expiresAt.getMonth() + durationMonths);
            }

            user.communityTier = tier;
            user.subscriptionExpiresAt = expiresAt;
            user.billingCycle = billingCycle;
            user.hasAutoPayEnabled = true;
            user.pendingTier = null;
            await user.save();

            // LOG REVENUE TRANSACTION (Simulate amount from tier if it's a mock)
            const plan = await this.planRepo.findOne({ where: { tier } });
            const amount = billingCycle === 'YEARLY' ? plan?.yearlyPrice : plan?.monthlyPrice;
            await this.notifyPaidStart(user, Number(amount || 0));

            await this.transactionRepo.create({
                userId: user.id,
                chapterId: user.chapterId,
                type: TransactionType.SUBSCRIPTION,
                amount: amount || 0,
                currency: 'USD',
                status: TransactionStatus.COMPLETED,
                membershipTier: tier,
                referenceNumber: `SUB-${Date.now()}`,
            } as any);

            return {
                message: `${tier} subscription active.`,
                expiresAt,
                user: {
                    id: user.id,
                    firstName: user.firstName,
                    lastName: user.lastName,
                    email: user.email,
                    systemRole: user.systemRole,
                    communityTier: user.communityTier,
                    isActive: user.isActive,
                    flags: user.flags,
                    hasAutoPayEnabled: user.hasAutoPayEnabled,
                }
            };
        } catch (err: any) {
            this.logger.error('Subscription Error', err.message);
            if (err instanceof BadRequestException) throw err;
            throw new Error(`Failed to process subscription: ${err.message}`);
        }
    }

    async getRevenueMetrics() {

        let activeSubscriptions = 0;
        let estimatedMonthlyRevenue = 0;

        try {
            const subscriptions = await (await this.getStripe()).subscriptions.list({ status: 'active', limit: 100 });
            activeSubscriptions = subscriptions.data.length;

            for (const sub of subscriptions.data) {
                const price = (sub.items.data[0].price.unit_amount || 0) / 100;
                const interval = sub.items.data[0].price.recurring?.interval;

                if (interval === 'month') {
                    estimatedMonthlyRevenue += price;
                } else if (interval === 'year') {
                    estimatedMonthlyRevenue += (price / 12);
                }
            }

            return {
                activeSubscriptions,
                estimatedMonthlyRevenue,
                estimatedAnnualRunRate: estimatedMonthlyRevenue * 12,
                currency: 'USD'
            };
        } catch (error: any) {
            this.logger.error('Failed to fetch revenue metrics from Stripe', error.message);
            throw new Error('Failed to fetch financial metrics');
        }
    }

    /**
     * Confirme un paiement Stripe Checkout (paiement unique) et active le plan pour l'utilisateur.
     * @param userId ID de l'utilisateur
     * @param sessionId ID de la session Stripe
     * @param tier Plan choisi
     * @param cycle Cycle de facturation (MONTHLY / YEARLY)
     */
    async confirmPaymentAndSubscribe(
        userId: string,
        sessionId: string,
        tier: CommunityTier,
        cycle: 'MONTHLY' | 'YEARLY',
    ) {
        // 1. Get Stripe instance (now returns the properly initialized instance)
        const stripe = await this.getStripe();

        // 2. Retrieve the session
        const session = await stripe.checkout.sessions.retrieve(sessionId);

        if (session.payment_status !== 'paid') {
            throw new BadRequestException('Le paiement n\'est pas encore complété.');
        }

        let paymentIntentId = session.payment_intent as string;
        let stripePeriodEnd: Date | null = null;

        if (session.subscription) {
            try {
                const subscriptionId = typeof session.subscription === 'string'
                    ? session.subscription
                    : session.subscription.id;
                const subscription = await stripe.subscriptions.retrieve(subscriptionId);
                const currentPeriodEnd = (subscription as any).current_period_end;
                if (currentPeriodEnd) {
                    stripePeriodEnd = new Date(currentPeriodEnd * 1000);
                }

                if (!paymentIntentId) {
                    const latestInvoiceId = typeof subscription.latest_invoice === 'string'
                        ? subscription.latest_invoice
                        : (subscription.latest_invoice as any)?.id;
                    if (latestInvoiceId) {
                        const invoice = await stripe.invoices.retrieve(latestInvoiceId);
                        paymentIntentId = (invoice as any).payment_intent as string;
                    }
                }
            } catch (e) {
                this.logger.warn(`Could not retrieve latest invoice for subscription ${session.subscription}`);
            }
        }

        // 3. Update the user
        const user = await this.userRepository.findByPk(userId);
        if (!user) {
            throw new BadRequestException('Utilisateur non trouvé');
        }

        if (session.customer) {
            user.stripeCustomerId = session.customer as string;
        }
        user.hasAutoPayEnabled = true;
        user.pendingTier = null;

        // Update tier and cycle
        user.communityTier = tier;
        user.billingCycle = cycle;

        // Use Stripe's billing period end when the checkout created a subscription.
        const durationMonths = cycle === 'YEARLY' ? 12 : 1;
        const expiresAt = stripePeriodEnd || new Date();
        if (!stripePeriodEnd) {
            expiresAt.setMonth(expiresAt.getMonth() + durationMonths);
        }
        user.subscriptionExpiresAt = expiresAt;

        if (!user.flags.includes(AccountFlags.ONBOARDING_COMPLETED)) {
            user.flags = [...user.flags, AccountFlags.ONBOARDING_COMPLETED];
        }

        await user.save();
        const plan = await this.planRepo.findOne({ where: { tier } });
        const amount = cycle === 'YEARLY' ? plan?.yearlyPrice : plan?.monthlyPrice;
        await this.notifyPaidStart(user, Number(amount || 0));

        // Log a revenue transaction idempotently

        await this.billingTxService.recordTransaction({
            userId: user.id,
            chapterId: user.chapterId,
            type: TransactionType.SUBSCRIPTION,
            amount: amount || 0,
            currency: 'USD',
            status: TransactionStatus.COMPLETED,
            stripePaymentIntentId: paymentIntentId,
            membershipTier: tier,
            referenceNumber: `CHECKOUT-${sessionId}`,
            metadata: { sessionId, cycle },
        });

        return {
            message: `Plan ${tier} activé avec succès pour ${durationMonths} mois.`,
            user: {
                id: user.id,
                communityTier: user.communityTier,
                subscriptionExpiresAt: user.subscriptionExpiresAt,
            },
        };
    }

    private async notifyPaidStart(user: User, value: number) {
        try {
            await this.memberIntegration?.onPaidStarted(user, value, 'USD');
        } catch (error) {
            this.logger.error(`Paid-start integration queue failed for ${user.email}: ${(error as Error).message}`);
        }
    }

    private async notifyTierChange(user: User) {
        try {
            await this.memberIntegration?.onTierChanged(user);
        } catch (error) {
            this.logger.error(`Tier-change integration queue failed for ${user.email}: ${(error as Error).message}`);
        }
    }
}