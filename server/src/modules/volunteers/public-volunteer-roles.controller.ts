import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { VolunteersService } from './volunteers.service';
import { VolunteerRolesPageSchema } from './dto/volunteers.schemas';

@ApiTags('Public Volunteer Roles')
@Controller('volunteers/public')
export class PublicVolunteerRolesController {
    constructor(private readonly volunteersService: VolunteersService) {}

    @ApiOperation({ summary: 'List open, published volunteer roles' })
    @ApiResponse({ status: 200, type: VolunteerRolesPageSchema })
    @Get('roles')
    getPublicRoles(
        @Query('chapterId') chapterId?: string,
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ) {
        return this.volunteersService.getActiveRoles(
            chapterId,
            Math.max(1, Number(page) || 1),
            Math.min(50, Math.max(1, Number(limit) || 10)),
        );
    }
}
