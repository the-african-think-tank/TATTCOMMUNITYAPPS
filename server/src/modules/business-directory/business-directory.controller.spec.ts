import { ForbiddenException } from '@nestjs/common';
import { BusinessDirectoryController } from './business-directory.controller';
import { BusinessDirectoryService } from './business-directory.service';
import { CommunityTier, SystemRole } from '../iam/enums/roles.enum';

describe('BusinessDirectoryController member access', () => {
  const business = {
    id: 'business-1',
    name: 'Community Partner',
    category: 'Technology',
    logoUrl: 'https://partner.example/logo.png',
    locationText: 'Accra',
    perkOffer: 'Discounted services',
    description: 'Full partner profile',
    website: 'https://partner.example',
    contactEmail: 'contact@partner.example',
    contactPhone: '555-0100',
    contactName: 'Partner Contact',
    additionalInfo: 'Private profile fields',
  };
  const service = {
    findAll: jest.fn(),
    findOne: jest.fn(),
    trackClick: jest.fn(),
  };
  let controller: BusinessDirectoryController;

  const freeMember = {
    user: {
      systemRole: SystemRole.COMMUNITY_MEMBER,
      communityTier: CommunityTier.FREE,
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new BusinessDirectoryController(service as unknown as BusinessDirectoryService);
    service.findAll.mockResolvedValue([business]);
    service.findOne.mockResolvedValue(business);
    service.trackClick.mockResolvedValue({ success: true });
  });

  it('returns previews without private contact or website details to Free members', async () => {
    const result = await controller.findAllForMembers(freeMember);

    expect(result).toEqual([{
      id: business.id,
      name: business.name,
      category: business.category,
      logoUrl: business.logoUrl,
    }]);
  });

  it('blocks Free members from business details and perk redemption', async () => {
    await expect(controller.findOne(business.id, freeMember)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.trackClick(business.id, freeMember)).rejects.toBeInstanceOf(ForbiddenException);
    expect(service.findOne).not.toHaveBeenCalled();
    expect(service.trackClick).not.toHaveBeenCalled();
  });

  it('keeps details available to paid members', async () => {
    const paidMember = {
      user: {
        systemRole: SystemRole.COMMUNITY_MEMBER,
        communityTier: CommunityTier.UBUNTU,
      },
    };

    await expect(controller.findOne(business.id, paidMember)).resolves.toBe(business);
    expect(service.findOne).toHaveBeenCalledWith(business.id);
  });
});
