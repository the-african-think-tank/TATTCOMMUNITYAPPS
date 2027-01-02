import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/sequelize';
import { User } from '../entities/user.entity';
import { CommunityTier, SystemRole } from '../enums/roles.enum';
import { CreateUserWithPasswordDto } from './dto/users.dto';
import { UsersService } from './users.service';

describe('UsersService', () => {
    let service: UsersService;
    let module: TestingModule;

    const userRepository = {
        findOne: jest.fn(),
        create: jest.fn(),
    };

    beforeEach(async () => {
        userRepository.findOne.mockReset().mockResolvedValue(null);
        userRepository.create.mockReset();

        module = await Test.createTestingModule({
            providers: [
                UsersService,
                { provide: getModelToken(User), useValue: userRepository },
            ],
        }).compile();

        service = module.get(UsersService);
    });

    afterEach(async () => {
        await module.close();
        jest.clearAllMocks();
    });

    it('archives a deleted email before a Superadmin creates a user', async () => {
        const dto: CreateUserWithPasswordDto = {
            email: 'member@example.com',
            firstName: 'Test',
            lastName: 'Member',
        };
        const deletedUser = {
            id: 'deleted-user-id',
            email: dto.email,
            deletedAt: new Date(),
            update: jest.fn().mockResolvedValue(undefined),
        };
        userRepository.findOne
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(deletedUser as unknown as User)
            .mockResolvedValueOnce(null);
        userRepository.create.mockResolvedValue({
            id: 'new-user-id',
            email: dto.email,
            firstName: dto.firstName,
            lastName: dto.lastName,
            systemRole: SystemRole.COMMUNITY_MEMBER,
            communityTier: CommunityTier.FREE,
        });

        await expect(service.createWithPassword(dto)).resolves.toMatchObject({
            message: 'User created successfully',
            user: { firstName: dto.firstName, lastName: dto.lastName },
        });

        expect(deletedUser.update).toHaveBeenCalledWith({ email: `deleted_${dto.email}` });
        expect(deletedUser.update.mock.invocationCallOrder[0]).toBeLessThan(userRepository.create.mock.invocationCallOrder[0]);
    });
});
