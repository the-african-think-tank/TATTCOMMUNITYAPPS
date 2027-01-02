import { Controller, Post, Get, Patch, Delete, Body, UseGuards, Request, Param, Query, HttpCode, HttpStatus, ForbiddenException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiExtraModels } from '@nestjs/swagger';
import { VolunteersService } from './volunteers.service';
import { ChaptersService } from '../chapters/chapters.service';
import { JwtAuthGuard } from '../iam/auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { VolunteerGuard } from '../../common/guards/volunteer.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { SystemRole } from '../iam/enums/roles.enum';
import {
    CreateVolunteerRoleDto,
    UpdateVolunteerRoleDto,
    UpdateVolunteerRoleStatusDto,
    ApplyVolunteerDto,
    UpdateApplicationStatusDto,
    CreateActivityDto,
    UpdateActivityDto,
    UpdateActivityStatusDto,
    CreateTrainingResourceDto,
    AssignVolunteerTrainingDto,
    LogVolunteerHoursDto,
    AddVolunteerFeedbackDto,
    UpdateVolunteerStatsDto
} from './dto/volunteers.dto';
import {
    VolunteerRoleSchema,
    VolunteerRolesPageSchema,
    VolunteerApplicationSchema,
    VolunteerActivitySchema,
    VolunteerStatSchema,
    TrainingResourceSchema,
    VolunteerMessageResponseSchema,
} from './dto/volunteers.schemas';

@ApiTags('Volunteers & Impact')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized — Token missing or invalid' })
@ApiResponse({ status: 403, description: 'Forbidden — Insufficient permissions' })
@UseGuards(JwtAuthGuard)
@ApiExtraModels(
    VolunteerRoleSchema,
    VolunteerApplicationSchema,
    VolunteerActivitySchema,
    VolunteerStatSchema,
    TrainingResourceSchema,
    VolunteerMessageResponseSchema,
)
@Controller('volunteers')
export class VolunteersController {
    constructor(
        private readonly volunteersService: VolunteersService,
        private readonly chaptersService: ChaptersService,
    ) { }

    private async resolveChapterScope(user: any, requestedChapterId?: string) {
        if (user?.systemRole !== SystemRole.REGIONAL_ADMIN) return requestedChapterId;

        const assignedChapter = await this.chaptersService.getMyChapter(user);
        if (requestedChapterId && requestedChapterId !== assignedChapter.id) {
            throw new ForbiddenException('You can only manage volunteer data in your assigned chapter.');
        }
        return assignedChapter.id;
    }

    // ─── PUBLIC / MEMBER ENDPOINTS ─────────────────────────────────────────────

    @ApiOperation({
        summary: 'Get all active volunteer roles',
        description: 'Retrieves current open positions for volunteers. Can be filtered by chapter.'
    })
    @ApiResponse({ status: 200, type: VolunteerRolesPageSchema })
    @Get('roles')
    async getRoles(
        @Query('chapterId') chapterId?: string,
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ) {
        return this.volunteersService.getActiveRoles(chapterId, Math.max(1, Number(page) || 1), Math.min(50, Math.max(1, Number(limit) || 10)));
    }

    @ApiOperation({
        summary: 'Apply to be a volunteer',
        description: 'Community members can apply for specific roles or submit a general application.'
    })
    @ApiResponse({ status: 201, type: VolunteerApplicationSchema })
    @Post('apply')
    @HttpCode(HttpStatus.CREATED)
    async apply(@Request() req, @Body() dto: ApplyVolunteerDto) {
        return this.volunteersService.apply(req.user.id, dto);
    }

    @ApiOperation({
        summary: 'Get my volunteer applications',
        description: 'Returns all volunteer applications submitted by the currently logged-in user.'
    })
    @ApiResponse({ status: 200, type: [VolunteerApplicationSchema] })
    @Get('my-applications')
    async getMyApplications(@Request() req) {
        return this.volunteersService.getMyApplications(req.user.id);
    }

    // ─── VOLUNTEER ENDPOINTS ───────────────────────────────────────────────────

    @ApiOperation({
        summary: 'Get assigned activities',
        description: 'Fetch all tasks assigned to the currently logged-in volunteer.'
    })
    @ApiResponse({ status: 200, type: [VolunteerActivitySchema] })
    @UseGuards(VolunteerGuard)
    @Get('my-activities')
    async getMyActivities(@Request() req) {
        return this.volunteersService.getVolunteerActivities(req.user.id);
    }

    @ApiOperation({ summary: 'Log volunteer service hours' })
    @UseGuards(VolunteerGuard)
    @Post('my-hours')
    async logMyHours(@Request() req, @Body() dto: LogVolunteerHoursDto) {
        return this.volunteersService.logVolunteerHours(req.user.id, dto);
    }

    @ApiOperation({ summary: 'List the current volunteer’s hour entries' })
    @UseGuards(VolunteerGuard)
    @Get('my-hours')
    async getMyHours(@Request() req) {
        return this.volunteersService.getVolunteerHourLogs(req.user.id);
    }

    @ApiOperation({ summary: 'Get an assigned activity with its full details' })
    @ApiResponse({ status: 200, type: VolunteerActivitySchema })
    @UseGuards(VolunteerGuard)
    @Get('my-activities/:id')
    async getMyActivity(@Request() req, @Param('id') id: string) {
        return this.volunteersService.getVolunteerActivity(req.user.id, id);
    }

    @ApiOperation({
        summary: 'Update activity status',
        description: 'Mark an activity as COMPLETED or DECLINED. Completing activities awards points.'
    })
    @ApiResponse({ status: 200, type: VolunteerMessageResponseSchema })
    @UseGuards(VolunteerGuard)
    @Patch('activities/:id/status')
    async updateActivityStatus(@Request() req, @Param('id') id: string, @Body() dto: UpdateActivityStatusDto) {
        return this.volunteersService.updateActivityStatus(req.user.id, id, dto);
    }

    @ApiOperation({
        summary: 'Get training resources',
        description: 'Access educational materials and guides available to the volunteer community.'
    })
    @ApiResponse({ status: 200, type: [TrainingResourceSchema] })
    @UseGuards(VolunteerGuard)
    @Get('training')
    async getTraining(@Request() req) {
        return this.volunteersService.getTrainingResources(req.user.id);
    }

    @ApiOperation({ summary: 'Get a training module and progress' })
    @UseGuards(VolunteerGuard)
    @Get('training/:id')
    async getTrainingModule(@Request() req, @Param('id') id: string) {
        return this.volunteersService.getTrainingResource(id, req.user.id);
    }

    @ApiOperation({ summary: 'Mark a training module complete' })
    @UseGuards(VolunteerGuard)
    @Patch('training/:id/complete')
    async completeTrainingModule(@Request() req, @Param('id') id: string) {
        return this.volunteersService.completeTrainingResource(id, req.user.id);
    }

    @ApiOperation({ summary: 'Get a training module for administration' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.VOLUNTEER_ADMIN, SystemRole.REGIONAL_ADMIN)
    @Get('admin/training/:id')
    async getAdminTrainingModule(@Param('id') id: string) {
        return this.volunteersService.getTrainingResource(id);
    }

    @ApiOperation({ summary: 'Get volunteer role stats' })
    @ApiResponse({ status: 200, type: VolunteerStatSchema })
    @Get('stats')
    async getStats(@Request() req) {
        return this.volunteersService.getStats(req.user.id);
    }

    @ApiOperation({
        summary: 'Get volunteer role details',
        description: 'Get deep-dive details for a specific role, including chapter information.'
    })
    @ApiResponse({ status: 200, type: VolunteerRoleSchema })
    @Get('roles/:id')
    async getRoleDetails(@Param('id') id: string, @Request() req) {
        const chapterId = await this.resolveChapterScope(req.user);
        return this.volunteersService.getRoleById(id, chapterId);
    }

    @ApiOperation({ summary: 'Get all volunteer roles (Admin - including drafts)' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.VOLUNTEER_ADMIN, SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.REGIONAL_ADMIN)
    @Get('admin/roles')
    async getAllRoles(@Request() req, @Query('chapterId') chapterId?: string) {
        const scopedChapterId = await this.resolveChapterScope(req.user, chapterId);
        return this.volunteersService.getAllRoles(scopedChapterId);
    }

    @ApiOperation({ summary: 'Get volunteer role (Admin)' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.VOLUNTEER_ADMIN, SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.REGIONAL_ADMIN)
    @Get('admin/roles/:id')
    async getRole(@Param('id') id: string, @Request() req) {
        const chapterId = await this.resolveChapterScope(req.user);
        return this.volunteersService.getRoleById(id, chapterId, true);
    }

    @ApiOperation({ summary: 'Update volunteer role (Admin)' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.VOLUNTEER_ADMIN, SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.REGIONAL_ADMIN)
    @Patch('admin/roles/:id')
    async updateRole(@Param('id') id: string, @Request() req, @Body() dto: UpdateVolunteerRoleDto) {
        const chapterId = await this.resolveChapterScope(req.user, dto.chapterId);
        return this.volunteersService.updateRole(id, dto, chapterId);
    }

    @ApiOperation({ summary: 'Publish or change volunteer role status (Admin)' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.VOLUNTEER_ADMIN, SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.REGIONAL_ADMIN)
    @Patch('admin/roles/:id/status')
    async updateRoleStatus(@Param('id') id: string, @Request() req, @Body() dto: UpdateVolunteerRoleStatusDto) {
        const chapterId = await this.resolveChapterScope(req.user);
        return this.volunteersService.updateRoleStatus(id, dto, chapterId);
    }

    @ApiOperation({ summary: 'Delete volunteer role (Admin)' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.VOLUNTEER_ADMIN, SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.REGIONAL_ADMIN)
    @Delete('admin/roles/:id')
    async deleteRole(@Param('id') id: string, @Request() req) {
        const chapterId = await this.resolveChapterScope(req.user);
        return this.volunteersService.deleteRole(id, chapterId);
    }

    @ApiOperation({ summary: 'Create a new volunteer role (Admin)' })
    @ApiResponse({ status: 201, type: VolunteerRoleSchema })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.VOLUNTEER_ADMIN, SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.REGIONAL_ADMIN)
    @Post('roles')
    async createRole(@Request() req, @Body() dto: CreateVolunteerRoleDto) {
        await this.resolveChapterScope(req.user, dto.chapterId);
        return this.volunteersService.createRole(req.user.id, dto);
    }

    @ApiOperation({ summary: 'Close a volunteer role (Admin)' })
    @ApiResponse({ status: 200, type: VolunteerMessageResponseSchema })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.VOLUNTEER_ADMIN, SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.REGIONAL_ADMIN)
    @Patch('roles/:id/close')
    async closeRole(@Param('id') id: string, @Request() req) {
        const chapterId = await this.resolveChapterScope(req.user);
        return this.volunteersService.closeRole(id, chapterId);
    }
    @ApiOperation({ summary: 'Get all applications (Admin)' })
    @ApiResponse({ status: 200, type: [VolunteerApplicationSchema] })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.VOLUNTEER_ADMIN, SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.REGIONAL_ADMIN)
    @Get('applications')
    async getApplications(@Request() req, @Query('roleId') roleId?: string) {
        const chapterId = await this.resolveChapterScope(req.user);
        return this.volunteersService.getApplications(req.user.id, roleId, chapterId);
    }

    @ApiOperation({ summary: 'Review/Approve application (Admin)' })
    @ApiResponse({ status: 200, type: VolunteerMessageResponseSchema })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.VOLUNTEER_ADMIN, SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.REGIONAL_ADMIN)
    @Patch('applications/:id/status')
    async reviewApplication(@Request() req, @Param('id') id: string, @Body() dto: UpdateApplicationStatusDto) {
        const chapterId = await this.resolveChapterScope(req.user);
        return this.volunteersService.updateApplicationStatus(req.user.id, id, dto, chapterId);
    }

    @ApiOperation({ summary: 'Create volunteer activity (Admin)' })
    @ApiResponse({ status: 201, type: VolunteerActivitySchema })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.VOLUNTEER_ADMIN, SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.REGIONAL_ADMIN)
    @Post('activities')
    async createActivity(@Request() req, @Body() dto: CreateActivityDto) {
        const chapterId = await this.resolveChapterScope(req.user, dto.chapterId);
        return this.volunteersService.createActivity(req.user.id, dto, chapterId);
    }

    @ApiOperation({ summary: 'List assigned volunteer activities (Admin)' })
    @ApiResponse({ status: 200, type: [VolunteerActivitySchema] })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.VOLUNTEER_ADMIN, SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.REGIONAL_ADMIN)
    @Get('admin/activities')
    async getAdminActivities(@Request() req, @Query('chapterId') chapterId?: string) {
        const scopedChapterId = await this.resolveChapterScope(req.user, chapterId);
        return this.volunteersService.getAdminActivities(scopedChapterId);
    }

    @ApiOperation({ summary: 'Get an assigned activity (Admin)' })
    @ApiResponse({ status: 200, type: VolunteerActivitySchema })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.VOLUNTEER_ADMIN, SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.REGIONAL_ADMIN)
    @Get('admin/activities/:id')
    async getAdminActivity(@Request() req, @Param('id') id: string) {
        const chapterId = await this.resolveChapterScope(req.user);
        return this.volunteersService.getAdminActivity(id, chapterId);
    }

    @ApiOperation({ summary: 'Update or reassign a volunteer activity (Admin)' })
    @ApiResponse({ status: 200, type: VolunteerActivitySchema })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.VOLUNTEER_ADMIN, SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.REGIONAL_ADMIN)
    @Patch('admin/activities/:id')
    async updateAdminActivity(@Request() req, @Param('id') id: string, @Body() dto: UpdateActivityDto) {
        const chapterId = await this.resolveChapterScope(req.user);
        return this.volunteersService.updateAdminActivity(id, dto, chapterId);
    }

    @ApiOperation({ summary: 'Delete an assigned volunteer activity (Admin)' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.VOLUNTEER_ADMIN, SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.REGIONAL_ADMIN)
    @Delete('admin/activities/:id')
    async deleteAdminActivity(@Request() req, @Param('id') id: string) {
        const chapterId = await this.resolveChapterScope(req.user);
        return this.volunteersService.deleteAdminActivity(id, chapterId);
    }

    @ApiOperation({ summary: 'Create training resource (Admin)' })
    @ApiResponse({ status: 201, type: TrainingResourceSchema })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.VOLUNTEER_ADMIN, SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.REGIONAL_ADMIN)
    @Post('training')
    async createTraining(@Request() req, @Body() dto: CreateTrainingResourceDto) {
        return this.volunteersService.createTrainingResource(req.user.id, dto);
    }

    @ApiOperation({ summary: 'Get admin dashboard stats (Admin)' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.VOLUNTEER_ADMIN, SystemRole.REGIONAL_ADMIN)
    @Get('admin/stats')
    async getAdminStats(@Request() req, @Query('chapterId') chapterId?: string) {
        const scopedChapterId = await this.resolveChapterScope(req.user, chapterId);
        return this.volunteersService.getAdminDashboardStats(scopedChapterId);
    }

    @ApiOperation({ summary: 'Get paginated volunteers list (Admin)' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.VOLUNTEER_ADMIN, SystemRole.REGIONAL_ADMIN)
    @Get('admin/list')
    async getAdminVolunteersList(
        @Request() req,
        @Query('page') page?: number,
        @Query('limit') limit?: number,
        @Query('search') search?: string,
        @Query('chapterId') chapterId?: string,
        @Query('status') status?: string,
    ) {
        const scopedChapterId = await this.resolveChapterScope(req.user, chapterId);
        return this.volunteersService.getAdminVolunteersList({ page, limit, search, chapterId: scopedChapterId, status });
    }

    @ApiOperation({ summary: 'Get paginated applications list (Admin)' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.VOLUNTEER_ADMIN, SystemRole.REGIONAL_ADMIN)
    @Get('admin/applications')
    async getAdminApplications(
        @Request() req,
        @Query('page') page?: number,
        @Query('limit') limit?: number,
        @Query('search') search?: string,
        @Query('status') status?: string,
        @Query('roleId') roleId?: string,
        @Query('chapterId') chapterId?: string,
    ) {
        const scopedChapterId = await this.resolveChapterScope(req.user, chapterId);
        return this.volunteersService.getAdminApplicationsList({ page, limit, search, status, roleId, chapterId: scopedChapterId });
    }

    @ApiOperation({ summary: 'Get training resource stats (Admin)' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.VOLUNTEER_ADMIN, SystemRole.REGIONAL_ADMIN)
    @Get('admin/training-stats')
    async getTrainingStats(@Request() req, @Query('chapterId') chapterId?: string) {
        const scopedChapterId = await this.resolveChapterScope(req.user, chapterId);
        return this.volunteersService.getTrainingStats(scopedChapterId);
    }

    @ApiOperation({ summary: 'Get volunteer profile (Admin)' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.VOLUNTEER_ADMIN, SystemRole.REGIONAL_ADMIN)
    @Get('admin/profile/:id')
    async getVolunteerProfile(@Param('id') id: string, @Request() req) {
        const chapterId = await this.resolveChapterScope(req.user);
        return this.volunteersService.getVolunteerProfile(id, chapterId);
    }

    @ApiOperation({ summary: 'Add volunteer feedback (Admin)' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.VOLUNTEER_ADMIN, SystemRole.REGIONAL_ADMIN)
    @Post('admin/profile/:id/feedback')
    async addFeedback(@Request() req, @Param('id') id: string, @Body() dto: AddVolunteerFeedbackDto) {
        const chapterId = await this.resolveChapterScope(req.user);
        return this.volunteersService.addFeedback(req.user.id, id, dto, chapterId);
    }

    @ApiOperation({ summary: 'Get volunteer feedback (Admin)' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.VOLUNTEER_ADMIN, SystemRole.REGIONAL_ADMIN)
    @Get('admin/profile/:id/feedback')
    async getVolunteerFeedback(@Param('id') id: string, @Request() req, @Query('page') page?: number, @Query('limit') limit?: number) {
        const chapterId = await this.resolveChapterScope(req.user);
        return this.volunteersService.getVolunteerFeedback(id, Number(page) || 1, Number(limit) || 5, chapterId);
    }

    @ApiOperation({ summary: 'Update volunteer stats (Admin)' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.VOLUNTEER_ADMIN, SystemRole.REGIONAL_ADMIN)
    @Patch('admin/profile/:id/stats')
    async updateVolunteerStats(@Param('id') id: string, @Request() req, @Body() dto: UpdateVolunteerStatsDto) {
        const chapterId = await this.resolveChapterScope(req.user);
        return this.volunteersService.updateVolunteerStats(id, dto, chapterId);
    }

    @ApiOperation({ summary: 'Assign a training module to a volunteer' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.VOLUNTEER_ADMIN, SystemRole.REGIONAL_ADMIN)
    @Post('admin/profile/:id/training')
    async assignVolunteerTraining(
        @Param('id') volunteerId: string,
        @Request() req,
        @Body() dto: AssignVolunteerTrainingDto,
    ) {
        const chapterId = await this.resolveChapterScope(req.user);
        return this.volunteersService.assignTrainingResource(volunteerId, dto.resourceId, chapterId);
    }

    @ApiOperation({ summary: 'Get activity templates (Admin)' })
    @UseGuards(RolesGuard)
    @Roles(SystemRole.ADMIN, SystemRole.SUPERADMIN, SystemRole.VOLUNTEER_ADMIN, SystemRole.REGIONAL_ADMIN)
    @Get('admin/activity-templates')
    async getActivityTemplates(@Request() req, @Query('chapterId') chapterId?: string) {
        const scopedChapterId = await this.resolveChapterScope(req.user, chapterId);
        return this.volunteersService.getActivityTemplates(scopedChapterId);
    }
}
