import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { Sequelize } from 'sequelize-typescript';
import { UserSeederService } from '../src/modules/iam/auth/user-seeder.service';
import { MembershipTier } from '../src/modules/membership/entities/membership-tier.entity';
import { Discount, DiscountType, DiscountDuration } from '../src/modules/membership/entities/discount.entity';
import { CommunityTier } from '../src/modules/iam/enums/roles.enum';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Migration Script: Production Database Initialization
 * 
 * 1. Synchronizes the database schema (applies current table structure).
 * 2. Seeds initial membership tiers & discounts (if missing).
 * 3. Seeds the default admin account from .env (if missing).
 */
async function deploy() {
    console.log('\n--- TATT Production DB Deployment ---');

    console.log('1. Bootstrapping application context...');
    const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });

    try {
        const sequelize = app.get(Sequelize);

        // This applies all entity structures (including new PostUpvote, PostBookmark, etc.)
        await sequelize.sync({ alter: true });
        console.log('Schema synchronized successfully.');

        console.log('3. Running manual SQL migrations (for ENUMs and complex schema changes)...');
        const migrationsDir = path.join(__dirname, 'migrations');
        if (fs.existsSync(migrationsDir)) {
            const files = fs.readdirSync(migrationsDir).filter((f: string) => f.endsWith('.sql')).sort();
            for (const file of files) {
                console.log(`   - Applying: ${file}`);
                const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
                await sequelize.query(sql);
            }
            console.log('   All manual migrations applied.');
        } else {
            console.log('   No manual migrations found.');
        }

        console.log('4. Seeding Membership Tiers...');
        const tiers = [
            {
                tier: CommunityTier.FREE,
                name: 'Free Member',
                description: 'Sankofa community membership.',
                perks: [
                    'Access to chapter events',
                    'Basic community forums',
                    'Newsletter updates',
                    'Premium Resource Library',
                    '25% off TATT Events',
                ],
                monthlyPrice: 0,
                yearlyPrice: 0,
            },
            {
                tier: CommunityTier.UBUNTU,
                name: 'Ubuntu Membership',
                description: 'Member directory, networking, job board, and partner benefits.',
                perks: [
                    'Member directory & networking',
                    'Job board access',
                    'Discounts from TATT business partners',
                    'Coursera Career Academy license ($399 value for $99)',
                    'Digital ID card, TATT T-shirt & discounted event access',
                    'Free Vendor Tables',
                ],
                monthlyPrice: 2499,
                yearlyPrice: 24990,
            },
            {
                tier: CommunityTier.IMANI,
                name: 'Imani Leadership',
                description: 'Mentorship, training, networking, and career mobility support.',
                perks: [
                    'Exclusive 1-on-1 mentorship opportunities',
                    'Free TATT Thrive workshops & master classes',
                    'Full access to the training & recordings library',
                    'Members-only networking events',
                    'Private investment & founder access sessions',
                    'Priority speaking & panel opportunities',
                    'Career mobility support',
                    'Pitch Event Access',
                    'Talent Access',
                ],
                monthlyPrice: 4999,
                yearlyPrice: 49990,
            },
            {
                tier: CommunityTier.KIONGOZI,
                name: 'Kiongozi Business',
                description: 'Business promotion, job posting, and BizGuider support.',
                perks: [
                    'Spotlight in the annual business feature',
                    'Logo placement & brand promotion',
                    'Free vendor table at every Mixer',
                    'Free job & staffing posts on the TATT job board',
                    'Small business coaching & capital-readiness support via BizGuider',
                ],
                monthlyPrice: 9999,
                yearlyPrice: 99990,
            }
        ];

        for (const t of tiers) {
            const [tier, created] = await MembershipTier.findOrCreate({
                where: { tier: t.tier },
                defaults: t as any
            });
            if (created) console.log(`   - Created ${t.name} tier`);
        }

        console.log('4. Seeding Initial Discounts...');
        const discounts = [
            {
                code: 'ANNUAL1FREE',
                name: 'Annual Free Month',
                discountType: DiscountType.FIXED,
                value: 2500,
                duration: DiscountDuration.ONCE,
            },
            {
                code: 'WELCOMETATT',
                name: 'Welcome 10%',
                discountType: DiscountType.PERCENTAGE,
                value: 10,
                duration: DiscountDuration.REPEATING,
                durationMonths: 3,
            }
        ];

        for (const d of discounts) {
            const [disc, created] = await Discount.findOrCreate({
                where: { code: d.code },
                defaults: d as any
            });
            if (created) console.log(`   - Created discount: ${d.code}`);
        }

        console.log('5. Ensuring Admin Account exists...');
        const userSeeder = app.get(UserSeederService);
        // UserSeederService.onApplicationBootstrap() would run automatically,
        // but we can ensure it runs here if the context didn't trigger it fully.
        await (userSeeder as any).seedDefaultAdmin();
        
        console.log('\nDeployment process completed successfully.');
    } catch (error) {
        console.error('Deployment failed:', error);
        process.exit(1);
    } finally {
        await app.close();
    }
}

deploy();
