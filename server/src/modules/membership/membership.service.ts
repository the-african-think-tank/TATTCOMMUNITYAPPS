import { Injectable, Logger, OnApplicationBootstrap, NotFoundException, Inject, forwardRef } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { MembershipTier } from './entities/membership-tier.entity';
import { MembershipPlan } from './entities/membership-plan.entity';
import { Discount, DiscountType, DiscountDuration } from './entities/discount.entity';
import { User } from '../iam/entities/user.entity';
import { CommunityTier, SystemRole } from '../iam/enums/roles.enum';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Sequelize } from 'sequelize-typescript';
import Stripe from 'stripe';
import { NotificationsService } from '../notifications/services/notifications.service';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import { NotificationType } from '../notifications/entities/notification.entity';
import { BroadcastsService } from '../notifications/services/broadcasts.service';
import { BroadcastAudience } from '../notifications/entities/broadcast.entity';
import { StripeCatalogService } from '../billing/stripe/services/stripe-catalog.service';

export function calculateMembershipGrowthRate(current: number, previous: number): string {
    if (previous === 0) return current === 0 ? '0%' : '—';
    const rate = ((current - previous) / previous) * 100;
    return `${rate >= 0 ? '+' : ''}${rate.toFixed(1)}%`;
}

@Injectable()
export class MembershipService implements OnApplicationBootstrap {
    private readonly logger = new Logger(MembershipService.name);
    private stripe: Stripe;

    constructor(
        @InjectModel(MembershipTier) private tierRepo: typeof MembershipTier,
        @InjectModel(MembershipPlan) private planRepo: typeof MembershipPlan,
        @InjectModel(Discount) private discountRepo: typeof Discount,
        @InjectModel(User) private userRepo: typeof User,
        @InjectModel(Chapter) private chapterRepo: typeof Chapter,
        private notificationsService: NotificationsService,
        private broadcastsService: BroadcastsService,
        private settingsService: SystemSettingsService,
        private configService: ConfigService,
        @Inject(forwardRef(() => StripeCatalogService))
        private stripeCatalogService: StripeCatalogService,
    ) { }

    private async getStripe() {
        return this.settingsService.getStripeInstance();
    }

    async onApplicationBootstrap() {
        if (this.configService.get('NODE_ENV') === 'production') {
            this.logger.log('Production environment detected. Skipping Membership Plan seeding.');
            return;
        }
        this.logger.log('Checking Membership Plans for seeding...');
        const planCount = await this.planRepo.count();
        if (planCount === 0) {
            this.logger.log('Seeding initial Membership Plans...');
            await this.seedPlans();
        }
    }

    private async seedPlans() {
        const plans = [
            {
                tier: CommunityTier.FREE,
                name: 'Sankofa',
                tagline: 'Join the community and connect with the African diaspora',
                monthlyPrice: 0,
                yearlyPrice: 0,
                features: [
                    'Access to chapter events',
                    'Basic community forums',
                    'Newsletter updates',
                    'Premium Resource Library',
                    '25% off TATT Events',
                ],
                isPopular: false,
                stripeMonthlyPriceId: null,
                stripeYearlyPriceId: null,
                hasYearlyDiscount: false,
                accessControls: [
                    { title: 'Free vendor tables', subtitle: 'Exhibition and sales opportunities', enabled: false },
                    { title: 'Pitch event access', subtitle: 'Priority invitation to funding sessions', enabled: false },
                    { title: 'Talent access', subtitle: 'Recruitment and networking priority', enabled: false },
                    { title: 'TATT-U job board', subtitle: 'Exclusive Talent Matchmaking', enabled: false },
                    { title: 'Premium resource library', subtitle: 'Research, Reports & Whitepapers', enabled: true }
                ]
            },
            {
                tier: CommunityTier.UBUNTU,
                name: 'Ubuntu',
                tagline: 'I am because we are',
                monthlyPrice: 24.99,
                yearlyPrice: 249.99,
                features: [
                    'All Sankofa features',
                    'Member directory & networking',
                    'Job board access',
                    'Discounts from TATT business partners',
                    'Coursera Career Academy license ($399 value for $99)',
                    'Digital ID card, TATT T-shirt & discounted event access',
                    'Invitation to the annual Members Appreciation Event',
                    'Free Vendor Tables',
                    'Premium Resource Library',
                    '25% off TATT Events',
                ],
                isPopular: true,
                stripeMonthlyPriceId: process.env.STRIPE_PRICE_UBUNTU_MONTHLY || null,
                stripeYearlyPriceId: process.env.STRIPE_PRICE_UBUNTU_YEARLY || null,
                hasYearlyDiscount: true,
                accessControls: [
                    { title: 'Free vendor tables', subtitle: 'Exhibition and sales opportunities', enabled: true },
                    { title: 'Pitch event access', subtitle: 'Priority invitation to funding sessions', enabled: false },
                    { title: 'Talent access', subtitle: 'Recruitment and networking priority', enabled: false },
                    { title: 'TATT-U job board', subtitle: 'Exclusive Talent Matchmaking', enabled: true },
                    { title: 'Premium resource library', subtitle: 'Research, Reports & Whitepapers', enabled: true }
                ]
            },
            {
                tier: CommunityTier.IMANI,
                name: 'Imani',
                tagline: 'Faith in our collective vision',
                monthlyPrice: 49.99,
                yearlyPrice: 499.99,
                features: [
                    'All Ubuntu features',
                    'Exclusive 1-on-1 mentorship opportunities',
                    'Free TATT Thrive workshops & master classes',
                    'Full access to the training & recordings library',
                    'Members-only networking events',
                    'Private investment & founder access sessions',
                    'Priority speaking & panel opportunities',
                    'Career mobility support: resume coaching, upskilling & placement with Fortune 500 partners',
                    'Closer access to TATT mentors & leaders',
                    'Free Vendor Tables',
                    'Pitch Event Access',
                    'Talent Access',
                    'Premium Resource Library',
                    '25% off TATT Events',
                ],
                isPopular: false,
                stripeMonthlyPriceId: process.env.STRIPE_PRICE_IMANI_MONTHLY || null,
                stripeYearlyPriceId: process.env.STRIPE_PRICE_IMANI_YEARLY || null,
                hasYearlyDiscount: true,
                accessControls: [
                    { title: 'Free vendor tables', subtitle: 'Exhibition and sales opportunities', enabled: true },
                    { title: 'Pitch event access', subtitle: 'Priority invitation to funding sessions', enabled: true },
                    { title: 'Talent access', subtitle: 'Recruitment and networking priority', enabled: true },
                    { title: 'TATT-U job board', subtitle: 'Exclusive Talent Matchmaking', enabled: true },
                    { title: 'Premium resource library', subtitle: 'Research, Reports & Whitepapers', enabled: true }
                ]
            },
            {
                tier: CommunityTier.KIONGOZI,
                name: 'Kiongozi',
                tagline: 'Leadership and legacy',
                monthlyPrice: 74.99,
                yearlyPrice: 749.99,
                features: [
                    'All Imani features',
                    'Spotlight in the annual business feature',
                    'Logo placement & brand promotion',
                    'Free vendor table at every Mixer',
                    'Free job & staffing posts on the TATT job board',
                    'Small business coaching & capital-readiness support via BizGuider',
                    'Free Vendor Tables',
                    'Pitch Event Access',
                    'Talent Access',
                    'TATT Job Board',
                    'Premium Resource Library',
                    '25% off TATT Events',
                ],
                isPopular: false,
                stripeMonthlyPriceId: process.env.STRIPE_PRICE_KIONGOZI_MONTHLY || null,
                stripeYearlyPriceId: process.env.STRIPE_PRICE_KIONGOZI_YEARLY || null,
                hasYearlyDiscount: true,
                accessControls: [
                    { title: 'Free vendor tables', subtitle: 'Exhibition and sales opportunities', enabled: true },
                    { title: 'Pitch event access', subtitle: 'Priority invitation to funding sessions', enabled: true },
                    { title: 'Talent access', subtitle: 'Recruitment and networking priority', enabled: true },
                    { title: 'TATT-U job board', subtitle: 'Exclusive Talent Matchmaking', enabled: true },
                    { title: 'Premium resource library', subtitle: 'Research, Reports & Whitepapers', enabled: true }
                ]
            }
        ];

        for (const planData of plans) {
            await this.planRepo.create(planData as any);
        }
        this.logger.log('Membership Plans seeded successfully.');
    }

    // --- Membership Plans (Onboarding & Admin) ---

    // --- Membership Plans (Onboarding & Admin) ---

    async findPlanByIdOrSlug(idOrSlug: string) {
        if (!idOrSlug) return null;

        const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
        const isUuid = uuidRegex.test(idOrSlug);

        if (isUuid) {
            const planByPk = await this.planRepo.findByPk(idOrSlug);
            if (planByPk) return planByPk;
        }

        const formattedSlug = idOrSlug.toUpperCase().replace(/-/g, '_');
        const formattedName = idOrSlug.toLowerCase().replace(/-/g, ' ');

        const conditions: any[] = [
            { tier: formattedSlug },
            Sequelize.where(Sequelize.fn('LOWER', Sequelize.col('name')), formattedName)
        ];

        if (isUuid) {
            conditions.unshift({ id: idOrSlug });
        }

        return this.planRepo.findOne({
            where: {
                [Op.or]: conditions
            }
        });
    }

    async getPlanByIdOrSlug(idOrSlug: string) {
        const plan = await this.findPlanByIdOrSlug(idOrSlug);
        if (!plan) throw new NotFoundException(`Membership plan '${idOrSlug}' not found`);
        return plan;
    }

    async getPlans() {
        return this.planRepo.findAll({
            order: [['monthlyPrice', 'ASC']]
        });
    }

    async updatePlan(idOrSlug: string, dto: any) {
        const plan = await this.getPlanByIdOrSlug(idOrSlug);
        
        const perksArray = dto.features || dto.perks || [];
        const cleanedPerks = Array.isArray(perksArray) 
            ? perksArray.filter((p: any) => typeof p === 'string' && p.trim() !== '')
            : [];

        const updateData: any = {
            ...dto,
            features: cleanedPerks,
        };

        // Check if prices changed and rotate on Stripe
        const newMonthly = dto.monthlyPrice !== undefined ? parseFloat(dto.monthlyPrice) : plan.monthlyPrice;
        const newYearly = dto.yearlyPrice !== undefined ? parseFloat(dto.yearlyPrice) : plan.yearlyPrice;

        const monthlyChanged = Math.abs(Number(newMonthly) - Number(plan.monthlyPrice)) > 0.001;
        const yearlyChanged = Math.abs(Number(newYearly) - Number(plan.yearlyPrice)) > 0.001;

        if ((monthlyChanged || yearlyChanged) && plan.tier !== 'FREE') {
            try {
                const productId = await this.stripeCatalogService.ensureProduct(
                    plan.tier,
                    dto.name || plan.name,
                    plan.tagline,
                );
                updateData.stripeProductId = productId;

                if (monthlyChanged) {
                    const newMonthlyPriceId = await this.stripeCatalogService.rotatePrice(
                        productId,
                        plan.stripeMonthlyPriceId,
                        Math.round(newMonthly * 100),
                        'month',
                        `${dto.name || plan.name} Monthly`,
                    );
                    updateData.stripeMonthlyPriceId = newMonthlyPriceId;
                }

                if (yearlyChanged) {
                    const newYearlyPriceId = await this.stripeCatalogService.rotatePrice(
                        productId,
                        plan.stripeYearlyPriceId,
                        Math.round(newYearly * 100),
                        'year',
                        `${dto.name || plan.name} Yearly`,
                    );
                    updateData.stripeYearlyPriceId = newYearlyPriceId;
                }
            } catch (stripeErr: any) {
                this.logger.warn(`Could not rotate Stripe price: ${stripeErr.message}`);
            }
        }

        try {
            const legacyTier = await this.tierRepo.findOne({
                where: { tier: plan.tier as any }
            });
            if (legacyTier) {
                await legacyTier.update({
                    name: dto.name || plan.name,
                    perks: cleanedPerks,
                    monthlyPrice: dto.monthlyPrice !== undefined ? Math.round(dto.monthlyPrice * 100) : legacyTier.monthlyPrice,
                    yearlyPrice: dto.yearlyPrice !== undefined ? Math.round(dto.yearlyPrice * 100) : legacyTier.yearlyPrice
                });
            }
        } catch (err) {
            this.logger.warn(`Could not sync legacy tier entity: ${err}`);
        }

        return plan.update(updateData);
    }


    async createPlan(dto: any) {
        const perksArray = dto.features || dto.perks || [];
        const cleanedPerks = Array.isArray(perksArray) 
            ? perksArray.filter((p: any) => typeof p === 'string' && p.trim() !== '')
            : [];

        return this.planRepo.create({
            ...dto,
            features: cleanedPerks
        });
    }

    async removePlan(idOrSlug: string) {
        const plan = await this.getPlanByIdOrSlug(idOrSlug);
        return plan.destroy();
    }

    // --- Legacy Tiers (Internal logic) ---

    async getTiers() {
        return this.getPlans();
    }

    async updateTier(idOrSlug: string, dto: any) {
        return this.updatePlan(idOrSlug, dto);
    }

    async createTier(dto: any) {
        return this.createPlan(dto);
    }

    async removeTier(idOrSlug: string) {
        return this.removePlan(idOrSlug);
    }

    // --- Discounts ---

    async getDiscounts() {
        const discounts = await this.discountRepo.findAll();
        try {
            const stripeCoupons = await (await this.getStripe()).coupons.list({ limit: 100 });
            return discounts.map(discount => {
                const stripeData = stripeCoupons.data.find(c => c.id === discount.stripeCouponId || c.id === discount.code);
                return {
                    ...discount.toJSON(),
                    usageCount: stripeData ? stripeData.times_redeemed : 0
                };
            });
        } catch (error: any) {
            if (error.type === 'StripeAuthenticationError') {
                this.logger.warn('Stripe API Key is invalid or unconfigured. Skipping live coupon syncing. Set STRIPE_SECRET_KEY in .env to enable.');
            } else {
                this.logger.error('Failed to sync Stripe coupons:', error.message);
            }
            return discounts.map(d => ({ ...d.toJSON(), usageCount: 0 }));
        }
    }

    async createDiscount(dto: any) {
        // Sync with Stripe
        try {
            const stripeCoupon = await (await this.getStripe()).coupons.create({
                name: dto.name,
                percent_off: dto.discountType === DiscountType.PERCENTAGE ? dto.value : undefined,
                amount_off: dto.discountType === DiscountType.FIXED ? dto.value : undefined,
                currency: dto.discountType === DiscountType.FIXED ? 'usd' : undefined,
                duration: dto.duration as any,
                duration_in_months: dto.duration === DiscountDuration.REPEATING ? dto.durationMonths : undefined,
                id: dto.code
            });

            const discount = await this.discountRepo.create({
                ...dto,
                stripeCouponId: stripeCoupon.id
            });

            // Trigger Unified Broadcast for members not on these plans
            if (dto.applicablePlans && dto.applicablePlans.length > 0) {
                try {
                    const targetPlans = dto.applicablePlans.join(', ');
                    await this.broadcastsService.createSystemBroadcast({
                        title: `Exclusive Offer: ${dto.name}`,
                        message: `Unlock ${dto.value}${dto.discountType === DiscountType.PERCENTAGE ? '%' : '$'} off on ${targetPlans} memberships! Limited time offer. Upgrade now to claim.`,
                        audienceType: BroadcastAudience.ALL, // Broadcast reaches all, but we can refine if needed. 
                        // For now ALL is better for visibility of the archive.
                        type: NotificationType.PROMOTION
                    });
                } catch (err) {
                    this.logger.error('Failed to dispatch discount broadcast', err);
                }
            }

            return discount;
        } catch (error: any) {
            this.logger.error(`Stripe Coupon creation failed: ${error.message}`);
            // Still create locally if Stripe fails (optional, but better to keep in sync)
            return this.discountRepo.create(dto);
        }
    }

    async updateDiscount(id: string, dto: any) {
        const discount = await this.discountRepo.findByPk(id);
        if (!discount) throw new Error('Discount not found');
        return discount.update(dto);
    }

    async removeDiscount(id: string) {
        const discount = await this.discountRepo.findByPk(id);
        if (!discount) throw new Error('Discount not found');

        // Sync with Stripe if possible
        if (discount.stripeCouponId) {
            try {
                await (await this.getStripe()).coupons.del(discount.stripeCouponId);
            } catch (error: any) {
                this.logger.warn(`Failed to delete Stripe coupon: ${error.message}`);
            }
        }

        return discount.destroy();
    }

    // --- Members Management ---

    async getSubscribedMembers(filters: any) {
        const { chapterId, tier, billingCycle, search, role, status, page = 1, limit = 10 } = filters;
        const where: any = {};
        const offset = (page - 1) * limit;

        if (status === 'ACTIVE') {
            where.deletedAt = null;
        } else if (status === 'ARCHIVED') {
            where.deletedAt = { [Op.ne]: null };
        }

        if (chapterId) {
            where.chapterId = chapterId;
        }

        if (tier) {
            where.communityTier = tier;
        }

        if (billingCycle) {
            where.billingCycle = billingCycle;
        }

        if (role) {
            if (role === 'COMMUNITY_MEMBER') {
                where.systemRole = SystemRole.COMMUNITY_MEMBER;
            } else if (role === 'STAFF') {
                where.systemRole = { [Op.ne]: SystemRole.COMMUNITY_MEMBER };
            }
        }

        if (search) {
            where[Op.or] = [
                { firstName: { [Op.iLike]: `%${search}%` } },
                { lastName: { [Op.iLike]: `%${search}%` } },
                { email: { [Op.iLike]: `%${search}%` } },
                { professionTitle: { [Op.iLike]: `%${search}%` } },
                { companyName: { [Op.iLike]: `%${search}%` } },
            ];
        }

        const { count, rows } = await this.userRepo.findAndCountAll({
            where,
            include: [{
                model: Chapter,
                as: 'chapter',
                attributes: ['id', 'name', 'code']
            }],
            order: [['createdAt', 'DESC']],
            limit,
            offset,
            paranoid: false
        });

        return {
            members: rows,
            total: count,
            page,
            limit,
            totalPages: Math.ceil(count / limit)
        };
    }

    async getChapters() {
        return this.chapterRepo.findAll({
            attributes: [
                'id', 
                'name', 
                'code',
                [Sequelize.fn('COUNT', Sequelize.col('members.id')), 'memberCount']
            ],
            include: [{
                model: User,
                as: 'members',
                attributes: [],
                required: false
            }],
            group: ['Chapter.id']
        });
    }

    async getMembershipAnalytics() {
        const now = new Date();
        const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const lastMonthLastDay = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
        const comparisonDay = Math.min(now.getDate(), lastMonthLastDay);
        const previousPeriodEnd = new Date(
            now.getFullYear(),
            now.getMonth() - 1,
            comparisonDay,
            now.getHours(),
            now.getMinutes(),
            now.getSeconds(),
            now.getMilliseconds(),
        );
        const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

        const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
        const growthLabels = [];
        for (let i = 5; i >= 0; i--) {
            growthLabels.push(months[(now.getMonth() - i + 12) % 12]);
        }

        const monitoredTiers = [CommunityTier.FREE, CommunityTier.UBUNTU, CommunityTier.IMANI, CommunityTier.KIONGOZI];
        const tierGrowth: any = {};

        // Calculate Tier Growth for the last 6 months
        for (const tier of monitoredTiers) {
            const monthlyCounts = await this.userRepo.findAll({
                attributes: [
                    [Sequelize.fn('DATE_TRUNC', 'month', Sequelize.col('createdAt')), 'month'],
                    [Sequelize.fn('COUNT', Sequelize.col('id')), 'count']
                ],
                where: {
                    systemRole: SystemRole.COMMUNITY_MEMBER,
                    communityTier: tier,
                    createdAt: { [Op.gte]: sixMonthsAgo }
                },
                group: [Sequelize.fn('DATE_TRUNC', 'month', Sequelize.col('createdAt'))],
                order: [[Sequelize.fn('DATE_TRUNC', 'month', Sequelize.col('createdAt')), 'ASC']],
                raw: true
            });

            // Fill in the 6-month array
            const data = new Array(6).fill(0);
            monthlyCounts.forEach((m: any) => {
                const date = new Date(m.month);
                const monthDiff = (now.getFullYear() - date.getFullYear()) * 12 + (now.getMonth() - date.getMonth());
                const index = 5 - monthDiff;
                if (index >= 0 && index < 6) {
                    data[index] = parseInt(m.count, 10);
                }
            });
            tierGrowth[tier] = data;
        }

        // Tier counts for current stats cards
        const tierStats = await Promise.all(monitoredTiers.map(async (tier) => {
            const [memberCount, currentPeriodSignups, previousPeriodSignups] = await Promise.all([
                this.userRepo.count({
                    where: { systemRole: SystemRole.COMMUNITY_MEMBER, communityTier: tier }
                }),
                this.userRepo.count({
                    where: {
                        systemRole: SystemRole.COMMUNITY_MEMBER,
                        communityTier: tier,
                        createdAt: { [Op.gte]: currentMonthStart, [Op.lt]: now }
                    }
                }),
                this.userRepo.count({
                    where: {
                        systemRole: SystemRole.COMMUNITY_MEMBER,
                        communityTier: tier,
                        createdAt: { [Op.gte]: lastMonthStart, [Op.lt]: previousPeriodEnd }
                    }
                }),
            ]);

            return {
                tier,
                memberCount,
                currentPeriodSignups,
                previousPeriodSignups,
                growthRate: calculateMembershipGrowthRate(currentPeriodSignups, previousPeriodSignups),
            };
        }));
        const tierStatsByTier = new Map(tierStats.map((stats) => [stats.tier, stats]));
        const freeMembers = tierStatsByTier.get(CommunityTier.FREE)?.memberCount ?? 0;
        const ubuntuCount = tierStatsByTier.get(CommunityTier.UBUNTU)?.memberCount ?? 0;
        const imaniCount = tierStatsByTier.get(CommunityTier.IMANI)?.memberCount ?? 0;
        const kiongoziCount = tierStatsByTier.get(CommunityTier.KIONGOZI)?.memberCount ?? 0;
        const totalGrowthRate = calculateMembershipGrowthRate(
            tierStats.reduce((total, stats) => total + stats.currentPeriodSignups, 0),
            tierStats.reduce((total, stats) => total + stats.previousPeriodSignups, 0),
        );

        return {
            labels: growthLabels,
            tierGrowth,
            totalGrowthRate,
            stats: {
                total: ubuntuCount + imaniCount + kiongoziCount + freeMembers,
                free: freeMembers,
                ubuntu: ubuntuCount,
                imani: imaniCount,
                kiongozi: kiongoziCount,
                activeGrowth: totalGrowthRate,
                freeRate: tierStatsByTier.get(CommunityTier.FREE)?.growthRate ?? '0%',
                ubuntuRate: tierStatsByTier.get(CommunityTier.UBUNTU)?.growthRate ?? '0%',
                imaniRate: tierStatsByTier.get(CommunityTier.IMANI)?.growthRate ?? '0%',
                kiongoziRate: tierStatsByTier.get(CommunityTier.KIONGOZI)?.growthRate ?? '0%',
            }
        };
    }

    async archiveMember(id: string) {
        this.logger.log(`Archiving member ${id}`);
        const user = await this.userRepo.findByPk(id, { paranoid: false });
        if (!user) throw new NotFoundException(`Member ${id} not found`);
        return user.destroy();
    }

    async restoreMember(id: string) {
        this.logger.log(`Restoring member ${id}`);
        return this.userRepo.restore({
            where: { id }
        });
    }

    async bulkArchive(memberIds: string[]) {
        this.logger.log(`Bulk archiving ${memberIds.length} members`);
        return this.userRepo.destroy({
            where: {
                id: { [Op.in]: memberIds }
            }
        });
    }

    async bulkRestore(memberIds: string[]) {
        this.logger.log(`Bulk restoring ${memberIds.length} members`);
        return this.userRepo.restore({
            where: {
                id: { [Op.in]: memberIds }
            }
        });
    }

    async bulkReassign(memberIds: string[], targetTier?: string) {
        this.logger.log(`Bulk reassigning ${memberIds.length} members to ${targetTier || 'FREE'}`);
        return this.userRepo.update(
            { communityTier: (targetTier as any) || CommunityTier.FREE },
            {
                where: {
                    id: { [Op.in]: memberIds }
                }
            }
        );
    }
}
