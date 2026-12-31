import { Injectable, NotFoundException, Logger, ConflictException, BadRequestException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { User } from '../entities/user.entity';
import { SystemRole, CommunityTier, AccountFlags } from '../enums/roles.enum';
import { Op } from 'sequelize';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { ProfessionalInterest } from '../../interests/entities/interest.entity';
import { CommunityIndustry } from '../../industries/entities/industry.entity';
import { UpdateProfileDto, CreateUserWithPasswordDto } from './dto/users.dto';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { archiveSoftDeletedUserEmail } from './archive-soft-deleted-user-email';
import { MemberIntegrationService } from '../../integrations/member-integration.service';
import { CONSENT_TEXT_VERSION } from '../../integrations/consent.constants';
import { normalizePhoneToE164 } from '../../integrations/phone.util';

@Injectable()
export class UsersService {
    private readonly logger = new Logger(UsersService.name);
    constructor(
        @InjectModel(User) private userRepository: typeof User,
        @Optional() private memberIntegration?: MemberIntegrationService,
    ) { }

    async findAllOrgMembers(query: { search?: string; role?: string; isActive?: boolean; chapterId?: string }) {
        const where: any = {
            systemRole: { [Op.ne]: SystemRole.COMMUNITY_MEMBER },
        };

        if (query.search) {
            where[Op.or] = [
                { firstName: { [Op.iLike]: `%${query.search}%` } },
                { lastName: { [Op.iLike]: `%${query.search}%` } },
                { email: { [Op.iLike]: `%${query.search}%` } },
            ];
        }

        if (query.role) {
            where.systemRole = query.role;
        }

        if (query.isActive !== undefined) {
            where.isActive = query.isActive;
        }

        if (query.chapterId) {
            where.chapterId = query.chapterId;
        }

        return this.userRepository.findAll({
            where,
            include: [{ model: Chapter, attributes: ['id', 'name', 'code'] }],
            order: [['createdAt', 'DESC']],
        });
    }

    async findOne(id: string) {
        const user = await this.userRepository.findByPk(id, {
            include: [{ model: Chapter, attributes: ['id', 'name', 'code'] }],
        });
        if (!user) throw new NotFoundException('User not found');
        return user;
    }

    async update(id: string, updateData: Partial<User>) {
        const user = await this.findOne(id);
        return user.update(updateData);
    }

    async remove(id: string) {
        const user = await this.findOne(id);
        await user.destroy();
        return { message: 'User permanently deleted' };
    }

    async getProfile(userId: string) {
        const user = await this.userRepository.findByPk(userId, {
            include: [
                { model: Chapter, attributes: ['id', 'name', 'code'] },
                { model: CommunityIndustry, as: 'industry', attributes: ['id', 'name'] },
                { model: ProfessionalInterest, as: 'interests', attributes: ['id', 'name'], through: { attributes: [] } }
            ],
            attributes: { exclude: ['password', 'twoFactorSecret', 'pendingTotpSecret'] }
        });
        if (!user) throw new NotFoundException('User not found');
        return user;
    }

    async updateProfile(userId: string, dto: UpdateProfileDto) {
        const user = await this.userRepository.findByPk(userId);
        if (!user) throw new NotFoundException('User not found');

        const { interests, phone, emailConsent, smsConsent, ...profileData } = dto;
        delete (profileData as { consentTextVersion?: string }).consentTextVersion;
        const previousPhone = user.phone || user.phoneNumber || null;
        const previousEmailConsent = Boolean(user.emailConsent);
        const previousSmsConsent = Boolean(user.smsConsent);
        const previousProfile = {
            firstName: user.firstName,
            lastName: user.lastName,
            chapterId: user.chapterId,
            professionTitle: user.professionTitle,
        };

        // Security: only Kiongozi can manage business info
        if (user.communityTier !== CommunityTier.KIONGOZI) {
            delete (profileData as any).businessName;
            delete (profileData as any).businessRole;
            delete (profileData as any).businessProfileLink;
        }

        // Convert empty chapterId/industryId to null for database compatibility
        if (profileData.chapterId === '') {
            profileData.chapterId = null as any;
        }
        if (profileData.industryId === '') {
            profileData.industryId = null as any;
        }

        let nextPhone = previousPhone;
        if (phone !== undefined) {
            if (phone === null || phone === '') {
                nextPhone = null;
            } else {
                nextPhone = normalizePhoneToE164(phone);
                if (!nextPhone) {
                    throw new BadRequestException('Phone number must be stored in E.164 format, for example +12145550123.');
                }
            }
            (profileData as any).phone = nextPhone;
            (profileData as any).phoneNumber = nextPhone;
        }

        const nextEmailConsent = emailConsent === undefined ? previousEmailConsent : Boolean(emailConsent);
        let nextSmsConsent = smsConsent === undefined ? previousSmsConsent : Boolean(smsConsent);
        if (!nextPhone) {
            nextSmsConsent = false;
        }
        if (smsConsent && !nextPhone) {
            throw new BadRequestException('SMS consent requires a phone number.');
        }

        const consentChanged = nextEmailConsent !== previousEmailConsent || nextSmsConsent !== previousSmsConsent;
        if (emailConsent !== undefined || smsConsent !== undefined || phone !== undefined) {
            (profileData as any).emailConsent = nextEmailConsent;
            (profileData as any).smsConsent = nextSmsConsent;
            if (consentChanged || (!user.consentTimestamp && (emailConsent !== undefined || smsConsent !== undefined))) {
                (profileData as any).consentTimestamp = new Date();
                (profileData as any).consentTextVersion = CONSENT_TEXT_VERSION;
            }
        }

        await user.update(profileData);

        if (interests) {
            await (user as any).setInterests(interests);
        }

        // --- Profile Completion Checker ---
        // Check if mandatory fields are present to mark profile as complete
        const updatedUser = await this.userRepository.findByPk(userId, {
            include: [{ model: ProfessionalInterest, as: 'interests', attributes: ['id'] }]
        });

        if (updatedUser) {
            const hasBasicInfo = !!(updatedUser.firstName && updatedUser.lastName);
            const hasProfessionalInfo = !!(updatedUser.professionTitle && updatedUser.industryId);
            const hasBio = !!(updatedUser.professionalHighlight && updatedUser.professionalHighlight.length > 2);
            const hasInterests = !!(updatedUser.interests && updatedUser.interests.length > 0);

            // Logic: Basic + Professional + (Bio OR Interests) is enough to consider "setup"
            if (hasBasicInfo && hasProfessionalInfo && (hasBio || hasInterests)) {
                if (!updatedUser.flags.includes(AccountFlags.PROFILE_COMPLETED)) {
                    const newFlags = [...updatedUser.flags, AccountFlags.PROFILE_COMPLETED];
                    updatedUser.set('flags', newFlags);
                    await updatedUser.save();
                    this.logger.log(`User ${userId} marked as PROFILE_COMPLETED`);
                }
            } else {
                // Remove flag if they clear mandatory fields
                if (updatedUser.flags.includes(AccountFlags.PROFILE_COMPLETED)) {
                    const newFlags = updatedUser.flags.filter(f => f !== AccountFlags.PROFILE_COMPLETED);
                    updatedUser.set('flags', newFlags);
                    await updatedUser.save();
                }
            }
        }

        try {
            if (this.memberIntegration && updatedUser) {
                if (consentChanged) {
                    await this.memberIntegration.onConsentChanged(updatedUser);
                }
                const profileChanged = previousPhone !== (updatedUser.phone || updatedUser.phoneNumber || null)
                    || previousProfile.firstName !== updatedUser.firstName
                    || previousProfile.lastName !== updatedUser.lastName
                    || previousProfile.chapterId !== updatedUser.chapterId
                    || previousProfile.professionTitle !== updatedUser.professionTitle;
                if (profileChanged) {
                    await this.memberIntegration.onProfileChanged(updatedUser);
                }
            }
        } catch (error) {
            this.logger.error(`Profile integration queue failed for ${userId}: ${(error as Error).message}`);
        }

        return this.getProfile(userId);
    }

    async requestDeletion(userId: string) {
        const user = await this.userRepository.findByPk(userId);
        if (!user) throw new NotFoundException('User not found');

        user.deletionRequestedAt = new Date();
        await user.save();

        return { message: 'Account scheduled for deletion. You have 14 days to cancel this request.' };
    }

    async cancelDeletion(userId: string) {
        const user = await this.userRepository.findByPk(userId);
        if (!user) throw new NotFoundException('User not found');

        user.deletionRequestedAt = null;
        await user.save();

        return { message: 'Account deletion request cancelled.' };
    }

    async getStats() {
        const totalStaff = await this.userRepository.count({
            where: { systemRole: { [Op.ne]: SystemRole.COMMUNITY_MEMBER } },
        });

        const activeAdmins = await this.userRepository.count({
            where: {
                systemRole: { [Op.in]: [SystemRole.ADMIN, SystemRole.SUPERADMIN] },
                isActive: true,
            },
        });

        const pendingApprovals = await this.userRepository.count({
            where: { isActive: false, systemRole: { [Op.ne]: SystemRole.COMMUNITY_MEMBER } },
        });

        const regionalChapters = await Chapter.count();

        return {
            totalStaff,
            activeAdmins,
            pendingApprovals,
            regionalChapters,
        };
    }

    async createWithPassword(dto: CreateUserWithPasswordDto) {
        const existingEmail = await this.userRepository.findOne({ where: { email: dto.email } });
        if (existingEmail) {
            throw new ConflictException('A user with this email already exists.');
        }

        const characters = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*';
        let password = '';
        for (let i = 0; i < 12; i++) {
            password += characters.charAt(crypto.randomInt(0, characters.length));
        }

        const hashedPassword = await bcrypt.hash(password, 12);
        await archiveSoftDeletedUserEmail(this.userRepository, dto.email);

        const user = await this.userRepository.create({
            firstName: dto.firstName,
            lastName: dto.lastName,
            email: dto.email,
            phoneNumber: dto.phoneNumber || null,
            professionTitle: dto.professionTitle || null,
            location: dto.location || null,
            chapterId: dto.chapterId || null,
            password: hashedPassword,
            systemRole: dto.systemRole ?? SystemRole.COMMUNITY_MEMBER,
            communityTier: dto.communityTier ?? CommunityTier.FREE,
            isActive: true,
            isApproved: true,
            passwordChangedAt: new Date(),
        });

        return {
            message: 'User created successfully',
            credentials: {
                email: user.email,
                password,
            },
            user: {
                id: user.id,
                firstName: user.firstName,
                lastName: user.lastName,
                systemRole: user.systemRole,
                communityTier: user.communityTier,
            }
        };
    }
}
