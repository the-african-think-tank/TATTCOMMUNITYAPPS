import { ConflictException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/sequelize';
import { UniqueConstraintError } from 'sequelize';
import { MailService } from '../../../common/mail/mail.service';
import { SecurityPolicyService } from '../../security/security-policy.service';
import { SystemSettingsService } from '../../system-settings/system-settings.service';
import { TwoFactorService } from '../../security/two-factor.service';
import { User } from '../entities/user.entity';
import { CommunityTier, SystemRole } from '../enums/roles.enum';
import { AddOrgMemberDto, BootstrapAdminDto, CommunitySignupDto, ForgotPasswordDto } from './dto/auth.dto';
import { AuthService } from './auth.service';

describe('AuthService', () => {
    let service: AuthService;
    let module: TestingModule;

    const userModel = {
        findOne: jest.fn(),
        create: jest.fn(),
    };
    const jwtService = { sign: jest.fn() };
    const configService = { get: jest.fn().mockReturnValue(undefined) };
    const mailService = {
        sendCommunityWelcomeEmail: jest.fn(),
        sendAdminInvite: jest.fn(),
        sendOrgWelcomeEmail: jest.fn(),
        sendPasswordReset: jest.fn(),
    };
    const securityPolicyService = {
        getPolicy: jest.fn(),
        validatePasswordStrength: jest.fn(),
        recordPasswordChange: jest.fn(),
    };

    beforeEach(async () => {
        userModel.findOne.mockReset().mockResolvedValue(null);
        userModel.create.mockReset();
        jwtService.sign.mockReset().mockReturnValue('test-token');
        configService.get.mockReset().mockReturnValue(undefined);
        mailService.sendCommunityWelcomeEmail.mockReset();
        mailService.sendAdminInvite.mockReset();
        mailService.sendOrgWelcomeEmail.mockReset();
        mailService.sendPasswordReset.mockReset();
        securityPolicyService.getPolicy.mockReset().mockResolvedValue({});
        securityPolicyService.validatePasswordStrength.mockReset().mockResolvedValue(undefined);
        securityPolicyService.recordPasswordChange.mockReset();

        module = await Test.createTestingModule({
            providers: [
                AuthService,
                { provide: getModelToken(User), useValue: userModel },
                { provide: JwtService, useValue: jwtService },
                { provide: MailService, useValue: mailService },
                { provide: SecurityPolicyService, useValue: securityPolicyService },
                { provide: TwoFactorService, useValue: {} },
                { provide: SystemSettingsService, useValue: {} },
                { provide: ConfigService, useValue: configService },
            ],
        }).compile();

        service = module.get(AuthService);
    });

    afterEach(async () => {
        await module.close();
        jest.clearAllMocks();
    });

    it('returns a conflict when the email becomes duplicate during signup', async () => {
        const dto: CommunitySignupDto = {
            firstName: 'Test',
            lastName: 'Member',
            email: 'member@example.com',
            password: 'strong-password',
            communityTier: CommunityTier.FREE,
        };
        userModel.create.mockRejectedValue(new UniqueConstraintError({
            fields: { email: dto.email },
            errors: [],
        }));

        await expect(service.signupCommunityMember(dto)).rejects.toBeInstanceOf(ConflictException);
    });

    it('renames a soft-deleted account email before creating a replacement', async () => {
        const dto: CommunitySignupDto = {
            firstName: 'Test',
            lastName: 'Member',
            email: 'member@example.com',
            password: 'strong-password',
            communityTier: CommunityTier.FREE,
        };
        const deletedUser = {
            id: 'deleted-user-id',
            email: dto.email,
            deletedAt: new Date(),
            update: jest.fn().mockResolvedValue(undefined),
        };
        userModel.create.mockResolvedValue({
            id: 'new-user-id',
            email: dto.email,
            firstName: dto.firstName,
            lastName: dto.lastName,
            systemRole: 'COMMUNITY_MEMBER',
            communityTier: CommunityTier.FREE,
            isActive: true,
            flags: [],
            isTwoFactorEnabled: false,
            hasAutoPayEnabled: true,
        });
        userModel.findOne
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(deletedUser as unknown as User)
            .mockResolvedValueOnce(null);

        await expect(service.signupCommunityMember(dto)).resolves.toMatchObject({
            user: { email: dto.email },
        });

        expect(deletedUser.update).toHaveBeenCalledWith({ email: `deleted_${dto.email}` });
        expect(deletedUser.update.mock.invocationCallOrder[0]).toBeLessThan(userModel.create.mock.invocationCallOrder[0]);
        expect(userModel.create).toHaveBeenCalledWith(expect.objectContaining({ email: dto.email }));
    });

    it('uses a unique archived email when the deleted email is already taken', async () => {
        const dto: CommunitySignupDto = {
            firstName: 'Test',
            lastName: 'Member',
            email: 'member@example.com',
            password: 'strong-password',
            communityTier: CommunityTier.FREE,
        };
        const deletedUser = {
            id: 'deleted-user-id',
            email: dto.email,
            deletedAt: new Date(),
            update: jest.fn().mockResolvedValue(undefined),
        };
        userModel.create.mockResolvedValue({
            id: 'new-user-id',
            email: dto.email,
            firstName: dto.firstName,
            lastName: dto.lastName,
            systemRole: 'COMMUNITY_MEMBER',
            communityTier: CommunityTier.FREE,
            isActive: true,
            flags: [],
            isTwoFactorEnabled: false,
            hasAutoPayEnabled: true,
        });
        userModel.findOne
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(deletedUser as unknown as User)
            .mockResolvedValueOnce({ id: 'previous-deleted-user' } as User);

        await expect(service.signupCommunityMember(dto)).resolves.toMatchObject({
            user: { email: dto.email },
        });

        expect(deletedUser.update).toHaveBeenCalledWith({
            email: `deleted_${deletedUser.id}_${dto.email}`,
        });
    });

    it('archives a deleted email before an admin adds an org member', async () => {
        const dto: AddOrgMemberDto = {
            firstName: 'Test',
            lastName: 'Member',
            email: 'member@example.com',
            professionTitle: 'Engineer',
            location: 'Remote',
            systemRole: SystemRole.SALES,
        };
        const deletedUser = {
            id: 'deleted-user-id',
            email: dto.email,
            deletedAt: new Date(),
            update: jest.fn().mockResolvedValue(undefined),
        };
        userModel.findOne
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(deletedUser as unknown as User)
            .mockResolvedValueOnce(null);
        userModel.create.mockResolvedValue({
            email: dto.email,
            firstName: dto.firstName,
        });

        await expect(service.addOrgMember(dto, { systemRole: SystemRole.ADMIN } as User)).resolves.toMatchObject({
            message: expect.stringContaining('Org member added successfully'),
        });

        expect(deletedUser.update).toHaveBeenCalledWith({ email: `deleted_${dto.email}` });
        expect(deletedUser.update.mock.invocationCallOrder[0]).toBeLessThan(userModel.create.mock.invocationCallOrder[0]);
    });

    it('archives a deleted email before creating the bootstrap admin', async () => {
        const dto: BootstrapAdminDto = {
            firstName: 'Test',
            lastName: 'Admin',
            email: 'admin@example.com',
            password: 'strong-password',
        };
        const deletedUser = {
            id: 'deleted-user-id',
            email: dto.email,
            deletedAt: new Date(),
            update: jest.fn().mockResolvedValue(undefined),
        };
        userModel.findOne
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(deletedUser as unknown as User)
            .mockResolvedValueOnce(null);
        userModel.create.mockResolvedValue({
            id: 'new-admin-id',
            email: dto.email,
            firstName: dto.firstName,
            systemRole: SystemRole.SUPERADMIN,
        });

        await expect(service.bootstrapFirstAdmin(dto)).resolves.toMatchObject({
            email: dto.email,
        });

        expect(deletedUser.update).toHaveBeenCalledWith({ email: `deleted_${dto.email}` });
        expect(deletedUser.update.mock.invocationCallOrder[0]).toBeLessThan(userModel.create.mock.invocationCallOrder[0]);
    });

    it('returns an error when a password-reset email is not registered', async () => {
        const dto: ForgotPasswordDto = { email: 'missing@example.com' };
        userModel.findOne.mockResolvedValue(null);

        await expect(service.forgotPassword(dto)).rejects.toBeInstanceOf(NotFoundException);
        expect(mailService.sendPasswordReset).not.toHaveBeenCalled();
    });

    it('sends a reset email when the account exists', async () => {
        const dto: ForgotPasswordDto = { email: 'member@example.com' };
        const user = {
            email: dto.email,
            save: jest.fn().mockResolvedValue(undefined),
        };
        userModel.findOne.mockResolvedValue(user);
        mailService.sendPasswordReset.mockResolvedValue(undefined);

        await expect(service.forgotPassword(dto)).resolves.toEqual({
            message: 'Password reset email sent.',
        });

        expect(user.save).toHaveBeenCalled();
        expect(mailService.sendPasswordReset).toHaveBeenCalledWith(dto.email, expect.any(String));
    });
});
