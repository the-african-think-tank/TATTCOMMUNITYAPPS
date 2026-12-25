import { Controller, Post, Get, Body, Req, Res, Headers, HttpStatus, RawBodyRequest, UseGuards, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiExtraModels } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { BillingService } from './billing.service';
import { SubscriberSchema, RevenueMetricsSchema, GenericMessageResponseSchema, SubscribeDto } from './dto/billing.schemas';
import { JwtAuthGuard } from '../iam/auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { SystemRole, CommunityTier } from '../iam/enums/roles.enum';
import { ConfirmPaymentDto } from './dto/billing.schemas';

import { StripeWebhookDispatcher } from './stripe/services/stripe-webhook-dispatcher';

@ApiTags('Billing & Subscriptions')
@ApiExtraModels(SubscriberSchema, RevenueMetricsSchema, GenericMessageResponseSchema)
@Controller('billing')
export class BillingController {
    constructor(
        private readonly billingService: BillingService,
        private readonly webhookDispatcher: StripeWebhookDispatcher,
    ) { }

    // Stripe Webhook Endpoint (Requires raw JSON payload matching signature)
    @ApiOperation({
        summary: 'Stripe Webhook Endpoint',
        description: 'Receives events from Stripe (subscription updates, payment success, etc.). **Requires raw JSON payload and signature verification.**'
    })
    @ApiResponse({ status: 200, description: 'Event received.' })
    @ApiResponse({ status: 400, description: 'Invalid signature or payload.' })
    @Post('webhook/stripe')
    async handleStripeWebhook(
        @Headers('stripe-signature') signature: string,
        @Req() req: RawBodyRequest<Request>,
        @Res() res: Response
    ) {
        if (!signature || !req.rawBody) {
            return res.status(HttpStatus.BAD_REQUEST).send('Missing payload or signature');
        }

        try {
            const result = await this.webhookDispatcher.dispatch(req.rawBody, signature);
            return res.status(HttpStatus.OK).send(result);
        } catch (err: any) {
            return res.status(HttpStatus.BAD_REQUEST).send(`Webhook Error: ${err.message}`);
        }
    }


    @ApiOperation({ summary: 'Get all active membership plans (Onboarding)' })
    @Get('plans')
    async getPlans() {
        return this.billingService.getPlans();
    }

    @ApiBearerAuth()
    @ApiOperation({ summary: 'Subscribe to a membership plan (Onboarding/Upgrade)' })
    @UseGuards(JwtAuthGuard)
    @Post('subscribe')
    async subscribe(@Req() req: any, @Body() dto: SubscribeDto) {
        const userId = req.user.id;
        return this.billingService.createSubscription(userId, dto.communityTier as any, dto.billingCycle as any, dto.paymentMethodId);
    }

    @ApiBearerAuth()
    @ApiOperation({ summary: 'Get default payment method for current user' })
    @UseGuards(JwtAuthGuard)
    @Get('payment-method')
    async getPaymentMethod(@Req() req: any) {
        return this.billingService.getDefaultPaymentMethod(req.user.id);
    }

    @ApiBearerAuth()
    @ApiOperation({ summary: 'Update default payment method' })
    @UseGuards(JwtAuthGuard)
    @Post('payment-method')
    async updatePaymentMethod(@Req() req: any, @Body() dto: { paymentMethodId: string }) {
        return this.billingService.updatePaymentMethod(req.user.id, dto.paymentMethodId);
    }

    @ApiBearerAuth()
    @ApiOperation({ summary: 'Toggle auto-pay status' })
    @UseGuards(JwtAuthGuard)
    @Post('autopay/toggle')
    async toggleAutoPay(@Req() req: any, @Body() dto: { enabled: boolean }) {
        return this.billingService.toggleAutoPay(req.user.id, dto.enabled);
    }

    @ApiBearerAuth()
    @ApiOperation({ summary: 'Cancel membership subscription at period end' })
    @UseGuards(JwtAuthGuard)
    @Post('cancel')
    async cancelSubscription(@Req() req: any, @Body() dto: { reason?: string }) {
        return this.billingService.cancelSubscription(req.user.id, dto.reason);
    }

    @ApiBearerAuth()
    @ApiOperation({ summary: 'Schedule membership downgrade to a lower paid tier at period end' })
    @UseGuards(JwtAuthGuard)
    @Post('downgrade')
    async scheduleDowngrade(@Req() req: any, @Body() dto: { targetTier: CommunityTier }) {
        return this.billingService.scheduleDowngrade(req.user.id, dto.targetTier);
    }

    @ApiBearerAuth()
    @ApiOperation({ summary: 'Cancel pending downgrade / subscription cancellation' })
    @UseGuards(JwtAuthGuard)
    @Post('cancel-downgrade')
    async cancelPendingDowngrade(@Req() req: any) {
        return this.billingService.cancelPendingDowngrade(req.user.id);
    }


    // --- ADMIN SUBSCRIPTION VIEWS ---

    @ApiBearerAuth()
    @ApiOperation({
        summary: 'Get all non-free subscribers (Admin only)',
        description: 'Returns a list of all members currently on a paid tier (Ubuntu, Imani, Kiongozi).'
    })
    @ApiResponse({ status: 200, description: 'List of subscribers.', type: [SubscriberSchema] })
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(SystemRole.ADMIN, SystemRole.SUPERADMIN)
    @Get('subscribers')
    async getSubscribers() {
        return this.billingService.getAllSubscribers();
    }

    @ApiBearerAuth()
    @ApiOperation({
        summary: 'Get upcoming renewals (Admin only)',
        description: 'Returns members with a pending cancellation and auto-pay disabled whose membership expires within the next 7 days.'
    })
    @ApiResponse({ status: 200, description: 'List of members needing renewal notification.', type: [SubscriberSchema] })
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(SystemRole.ADMIN, SystemRole.SUPERADMIN)
    @Get('renewals')
    async getRenewals() {
        return this.billingService.getUpcomingRenewals();
    }

    @ApiBearerAuth()
    @ApiOperation({
        summary: 'Notify upcoming renewals (Admin only)',
        description: 'Sends renewal reminder emails to all members returned by the `/renewals` endpoint.'
    })
    @ApiResponse({ status: 200, description: 'Internal notification run summary.', type: GenericMessageResponseSchema })
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(SystemRole.ADMIN, SystemRole.SUPERADMIN)
    @Post('notify-renewals')
    @HttpCode(HttpStatus.OK)
    async notifyRenewals() {
        return this.billingService.notifyUpcomingRenewals();
    }

    @ApiBearerAuth()
    @ApiOperation({
        summary: 'Get revenue metrics (SuperAdmin only)',
        description: 'Calculates MRR (Monthly Recurring Revenue) and ARR (Annual Run Rate) based on active Stripe subscriptions.'
    })
    @ApiResponse({ status: 200, description: 'Financial metrics.', type: RevenueMetricsSchema })
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(SystemRole.SUPERADMIN) // Strictly Superadmin for financial metrics
    @Get('revenue')
    async getRevenue() {
        return this.billingService.getRevenueMetrics();
    }

    @ApiBearerAuth()
    @ApiOperation({ summary: 'Confirme un paiement Stripe Checkout et active l\'abonnement' })
    @ApiResponse({ status: 200, description: 'Abonnement créé avec succès' })
    @ApiResponse({ status: 400, description: 'Paiement non complété ou invalide' })
    @Post('confirm-payment')
    @UseGuards(JwtAuthGuard)
    async confirmPayment(
        @Req() req: any,
        @Body() dto: ConfirmPaymentDto,
    ) {
        const userId = req.user.id;
        return this.billingService.confirmPaymentAndSubscribe(
            userId,
            dto.sessionId,
            dto.communityTier as CommunityTier,
            dto.billingCycle as 'MONTHLY' | 'YEARLY',
        );
    }


}
