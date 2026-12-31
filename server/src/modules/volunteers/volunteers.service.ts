import { Injectable, Logger, NotFoundException, ForbiddenException, BadRequestException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { VolunteerRole, VolunteerWorkMode } from './entities/volunteer-role.entity';
import { VolunteerApplication, ApplicationStatus } from './entities/volunteer-application.entity';
import { VolunteerActivity, ActivityStatus } from './entities/volunteer-activity.entity';
import { VolunteerTrainingResource } from './entities/volunteer-training.entity';
import { VolunteerStat, VolunteerGrade, VolunteerStatus } from './entities/volunteer-stat.entity';
import { VolunteerTrainingProgress } from './entities/volunteer-training-progress.entity';
import { VolunteerFeedback } from './entities/volunteer-feedback.entity';
import { VolunteerHourLog } from './entities/volunteer-hour-log.entity';
import { User } from '../iam/entities/user.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Connection, ConnectionStatus } from '../connections/entities/connection.entity';
import { ActivityTemplate } from './entities/activity-template.entity';
import { AccountFlags } from '../iam/enums/roles.enum';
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
    LogVolunteerHoursDto,
} from './dto/volunteers.dto';
import { Op } from 'sequelize';

import { NotificationType } from '../notifications/entities/notification.entity';
import { NotificationsService } from '../notifications/services/notifications.service';
import { BroadcastsService } from '../notifications/services/broadcasts.service';
import { BroadcastAudience } from '../notifications/entities/broadcast.entity';
import { MailService } from '../../common/mail/mail.service';
import { MemberIntegrationService } from '../integrations/member-integration.service';

@Injectable()
export class VolunteersService {
    private readonly logger = new Logger(VolunteersService.name);

    constructor(
        @InjectModel(VolunteerRole) private roleModel: typeof VolunteerRole,
        @InjectModel(VolunteerApplication) private applicationModel: typeof VolunteerApplication,
        @InjectModel(VolunteerActivity) private activityModel: typeof VolunteerActivity,
        @InjectModel(VolunteerTrainingResource) private trainingModel: typeof VolunteerTrainingResource,
        @InjectModel(VolunteerStat) private statModel: typeof VolunteerStat,
        @InjectModel(VolunteerTrainingProgress) private progressModel: typeof VolunteerTrainingProgress,
        @InjectModel(VolunteerFeedback) private feedbackModel: typeof VolunteerFeedback,
        @InjectModel(User) private userModel: typeof User,
        @InjectModel(Connection) private connectionRepo: typeof Connection,
        @InjectModel(ActivityTemplate) private activityTemplateModel: typeof ActivityTemplate,
        private notificationsService: NotificationsService,
        private broadcastsService: BroadcastsService,
        private mailService: MailService,
        @InjectModel(VolunteerHourLog) private hourLogModel: typeof VolunteerHourLog,
        @Optional() private memberIntegration?: MemberIntegrationService,
    ) { }

    // ─── ROLES (Admin) ─────────────────────────────────────────────────────────

    async createRole(createdBy: string, dto: CreateVolunteerRoleDto) {
        const isDraft = dto.isDraft ?? false;
        const role = await this.roleModel.create({
            ...dto,
            workMode: dto.workMode || VolunteerWorkMode.IN_PERSON,
            isDraft,
            isActive: isDraft ? false : dto.isActive ?? true,
            createdBy,
            openUntil: new Date(dto.openUntil)
        } as any);

        if (role.isActive && !role.isDraft) this.notifyMembersForRole(role);

        return role;
    }

    async getRoleById(id: string, chapterId?: string, includeAdminOnly = false) {
        const role = await this.roleModel.findByPk(id, {
            include: [{ model: Chapter }]
        });
        if (!role) throw new NotFoundException('Role not found');
        if (!includeAdminOnly && (!role.isActive || role.isDraft || role.openUntil <= new Date())) {
            throw new NotFoundException('Role not found');
        }
        if (chapterId && role.chapterId !== chapterId) {
            throw new ForbiddenException('You can only manage roles in your assigned chapter.');
        }
        return role;
    }

    private async notifyMembersForRole(role: VolunteerRole) {
        try {
            await this.broadcastsService.createSystemBroadcast({
                title: 'Strategic Volunteer Role Opened',
                message: `A new strategic volunteer role "${role.name}" has been created in your local TATT chapter. Your contribution can drive significant impact.`,
                audienceType: BroadcastAudience.CHAPTER_SPECIFIC,
                targetChapterId: role.chapterId
            });
            this.logger.log(`Automatic system broadcast dispatched for role: ${role.name}`);
        } catch (error) {
            this.logger.error(`Failed to send automated broadcast for role ${role.id}`, error.stack);
        }
    }

    async getActiveRoles(chapterId?: string, page = 1, limit = 10) {
        const where: any = { isActive: true, isDraft: false, openUntil: { [Op.gt]: new Date() } };
        if (chapterId) where.chapterId = chapterId;
        const { rows, count } = await this.roleModel.findAndCountAll({
            where,
            attributes: [
                'id',
                'name',
                'location',
                'workMode',
                'chapterId',
                'weeklyHours',
                'durationMonths',
                'description',
                'responsibilities',
                'requiredSkills',
                'spotsNeeded',
                'openUntil',
                'isActive',
                'isDraft',
                'grade',
            ],
            include: [{ model: Chapter, attributes: ['id', 'name', 'code'] }],
            order: [['createdAt', 'DESC']],
            limit,
            offset: (page - 1) * limit,
        });
        return { data: rows, total: count, page, totalPages: Math.ceil(count / limit) };
    }

    async getAllRoles(chapterId?: string) {
        const where: any = {};
        if (chapterId) where.chapterId = chapterId;
        const roles = await this.roleModel.findAll({
            where,
            include: ['chapter'],
            order: [['createdAt', 'DESC']]
        });
        return Promise.all(roles.map(async (role) => {
            const [applicationsCount, approvedCount] = await Promise.all([
                this.applicationModel.count({ where: { roleId: role.id } }),
                this.applicationModel.count({ where: { roleId: role.id, status: ApplicationStatus.APPROVED } }),
            ]);
            return { ...role.toJSON(), applicationsCount, isAssigned: approvedCount > 0 };
        }));
    }

    async updateRole(roleId: string, dto: UpdateVolunteerRoleDto, chapterId?: string) {
        if (!Object.keys(dto).length) throw new BadRequestException('At least one role field must be provided');
        const role = await this.roleModel.findByPk(roleId);
        if (!role) throw new NotFoundException('Role not found');
        if (chapterId && role.chapterId !== chapterId) {
            throw new ForbiddenException('You can only manage roles in your assigned chapter.');
        }
        if (dto.chapterId && chapterId && dto.chapterId !== chapterId) {
            throw new ForbiddenException('You can only move roles within your assigned chapter.');
        }

        const wasActive = role.isActive && !role.isDraft;
        const { openUntil, ...updates } = dto;
        Object.assign(role, updates);
        if (openUntil) role.openUntil = new Date(openUntil);
        if (role.isDraft) role.isActive = false;
        await role.save();
        if (!wasActive && role.isActive && !role.isDraft) this.notifyMembersForRole(role);
        return role;
    }

    async updateRoleStatus(roleId: string, dto: UpdateVolunteerRoleStatusDto, chapterId?: string) {
        if (!Object.keys(dto).length) throw new BadRequestException('Role status must be provided');
        const role = await this.roleModel.findByPk(roleId);
        if (!role) throw new NotFoundException('Role not found');
        if (chapterId && role.chapterId !== chapterId) {
            throw new ForbiddenException('You can only manage roles in your assigned chapter.');
        }

        const wasActive = role.isActive && !role.isDraft;
        const isDraft = dto.isDraft ?? role.isDraft;
        role.isDraft = isDraft;
        role.isActive = isDraft ? false : dto.isActive ?? role.isActive;
        await role.save();
        if (!wasActive && role.isActive && !role.isDraft) this.notifyMembersForRole(role);
        return role;
    }

    async deleteRole(roleId: string, chapterId?: string) {
        const role = await this.roleModel.findByPk(roleId);
        if (!role) throw new NotFoundException('Role not found');
        if (chapterId && role.chapterId !== chapterId) {
            throw new ForbiddenException('You can only manage roles in your assigned chapter.');
        }
        await role.destroy();
        return { message: 'Role deleted' };
    }

    async closeRole(roleId: string, chapterId?: string) {
        const role = await this.roleModel.findByPk(roleId);
        if (!role) throw new NotFoundException('Role not found');
        if (chapterId && role.chapterId !== chapterId) {
            throw new ForbiddenException('You can only manage roles in your assigned chapter.');
        }
        role.isActive = false;
        await role.save();
        return { message: 'Role closed' };
    }

    // ─── APPLICATIONS ──────────────────────────────────────────────────────────

    async apply(userId: string, dto: ApplyVolunteerDto) {
        if (dto.roleId) {
            const role = await this.roleModel.findByPk(dto.roleId);
            if (!role || !role.isActive || role.isDraft || role.openUntil <= new Date()) {
                throw new NotFoundException('Volunteer role not found or no longer accepting applications');
            }
        }

        // Check if user already has a pending application for this role
        const existing = await this.applicationModel.findOne({
            where: { userId, roleId: dto.roleId || null, status: ApplicationStatus.PENDING }
        });
        if (existing) throw new BadRequestException('You already have a pending application.');

        const payload: any = { ...dto, userId };
        if (dto.birthDate) payload.birthDate = new Date(dto.birthDate);
        const application = await this.applicationModel.create(payload);
        const user = await this.userModel.findByPk(userId);
        
        // Notify Admins, Super Admins, and Regional Admins
        try {
            const admins = await this.userModel.findAll({
                where: {
                    systemRole: {
                        [Op.in]: ['SUPERADMIN', 'ADMIN', 'REGIONAL_ADMIN']
                    }
                }
            });

            let roleName = 'General Volunteering';
            if (dto.roleId) {
                const role = await this.roleModel.findByPk(dto.roleId);
                if (role) roleName = role.name;
            }

            const message = `${user?.firstName} ${user?.lastName} has applied for: ${roleName}`;

            await Promise.all(admins.map(admin => 
                this.notificationsService.create(
                    admin.id,
                    NotificationType.VOLUNTEER_APPLICATION,
                    'New Volunteer Application',
                    message
                )
            ));
        } catch (error) {
            this.logger.error('Failed to notify admins of new volunteer application', error.stack);
        }

        return application;
    }

    async getMyApplications(userId: string) {
        return this.applicationModel.findAll({
            where: { userId },
            include: [{ model: VolunteerRole }],
            order: [['createdAt', 'DESC']],
        });
    }

    async getApplications(adminId: string, roleId?: string, chapterId?: string) {
        const where: any = {};
        if (roleId) {
            if (chapterId) await this.getRoleById(roleId, chapterId, true);
            where.roleId = roleId;
        }
        const userInclude: any = { model: User, as: 'user', attributes: ['id', 'firstName', 'lastName', 'email', 'chapterId'] };
        const roleInclude: any = { model: VolunteerRole, as: 'role' };
        if (chapterId) {
            where[Op.or] = [
                { '$user.chapterId$': chapterId },
                { '$role.chapterId$': chapterId },
            ];
            userInclude.required = false;
            roleInclude.required = false;
        }
        return this.applicationModel.findAll({
            where,
            include: [
                userInclude,
                roleInclude,
            ]
        });
    }

    async updateApplicationStatus(adminId: string, applicationId: string, dto: UpdateApplicationStatusDto, chapterId?: string) {
        const app = await this.applicationModel.findByPk(applicationId, { include: [User] });
        if (!app) throw new NotFoundException('Application not found');
        if (chapterId) {
            const applicant = await this.userModel.findByPk(app.userId);
            const role = app.roleId ? await this.roleModel.findByPk(app.roleId) : null;
            if (applicant?.chapterId !== chapterId && role?.chapterId !== chapterId) {
                throw new ForbiddenException('You can only review applications for your assigned chapter.');
            }
        }

        app.status = dto.status;
        if (dto.interviewTime) app.interviewTime = new Date(dto.interviewTime);
        if (dto.adminNotes) app.adminNotes = dto.adminNotes;
        await app.save();

        if (dto.status === ApplicationStatus.APPROVED) {
            // Upgrade user to volunteer
            const user = await this.userModel.findByPk(app.userId);
            if (user) {
                if (!user.flags.includes(AccountFlags.VOLUNTEER)) {
                    user.flags = [...user.flags, AccountFlags.VOLUNTEER];
                    await user.save();
                    try {
                        await this.memberIntegration?.onProfileChanged(user);
                    } catch (integrationError) {
                        this.logger.error(`Volunteer HubSpot queue failed for ${user.email}: ${(integrationError as Error).message}`);
                    }
                }
                // Initialize stats
                await this.statModel.findOrCreate({ where: { userId: user.id } });

                // AUTOMATION: Create a connection between Admin and Volunteer to enable Direct Chat
                const existingConn = await this.connectionRepo.findOne({
                    where: {
                        [Op.or]: [
                            { requesterId: adminId, recipientId: user.id },
                            { requesterId: user.id, recipientId: adminId },
                        ]
                    }
                });

                if (!existingConn) {
                    await this.connectionRepo.create({
                        requesterId: adminId,
                        recipientId: user.id,
                        status: ConnectionStatus.ACCEPTED,
                        message: 'System-generated connection for volunteer coordination.'
                    });
                } else if (existingConn.status !== ConnectionStatus.ACCEPTED) {
                    existingConn.status = ConnectionStatus.ACCEPTED;
                    await existingConn.save();
                }
            }
        }

        return { message: `Application ${dto.status.toLowerCase()}`, status: app.status };
    }

    // ─── ACTIVITIES ────────────────────────────────────────────────────────────
    
    async getActivityTemplates(chapterId?: string) {
        const where: any = { isActive: true };
        if (chapterId) where.chapterId = chapterId;
        return this.activityTemplateModel.findAll({
            where,
            include: [{ model: Chapter, attributes: ['id', 'name'] }],
        });
    }

    async createActivityTemplate(adminId: string, dto: any) {
        return this.activityTemplateModel.create({ ...dto } as any);
    }

    async createActivity(adminId: string, dto: CreateActivityDto, chapterId?: string) {
        if (chapterId && dto.chapterId !== chapterId) {
            throw new ForbiddenException('You can only create activities in your assigned chapter.');
        }

        const volunteer = await this.userModel.findByPk(dto.assignedToId);
        if (!volunteer) throw new NotFoundException('Volunteer not found');
        this.assertVolunteerAssignee(volunteer);
        if (volunteer.chapterId !== dto.chapterId) {
            throw new ForbiddenException('You can only assign activities to volunteers in the activity chapter.');
        }

        const activity = await this.activityModel.create({
            ...dto,
            dueDate: new Date(dto.dueDate)
        } as any);

        await this.mailService.sendVolunteerActivityAssignmentEmail(
            volunteer.email,
            volunteer.firstName || 'Volunteer',
            activity.title,
            activity.description,
            activity.dueDate,
            activity.estimatedHours,
        );
        await this.notifyActivityAssignment(volunteer, activity.title);

        return activity;
    }

    async getVolunteerActivities(volunteerId: string) {
        return this.activityModel.findAll({
            where: { assignedToId: volunteerId },
            order: [['dueDate', 'ASC']]
        });
    }

    async logVolunteerHours(volunteerId: string, dto: LogVolunteerHoursDto) {
        const volunteer = await this.userModel.findByPk(volunteerId);
        if (!volunteer) throw new NotFoundException('Volunteer not found');
        this.assertVolunteerAssignee(volunteer);

        return this.statModel.sequelize.transaction(async (transaction) => {
            const stats = await this.statModel.findOne({
                where: { userId: volunteerId },
                transaction,
                lock: transaction.LOCK.UPDATE,
            });
            if (!stats) throw new NotFoundException('Volunteer statistics not found');
            const log = await this.hourLogModel.create({
                userId: volunteerId,
                hours: dto.hours,
                description: dto.description,
                workedOn: dto.workedOn,
            }, { transaction });
            stats.totalHours = Number(stats.totalHours) + dto.hours;
            await stats.save({ transaction });
            return { log, totalHours: stats.totalHours };
        });
    }

    async getVolunteerHourLogs(volunteerId: string) {
        const [logs, stats] = await Promise.all([
            this.hourLogModel.findAll({
                where: { userId: volunteerId },
                order: [['workedOn', 'DESC'], ['createdAt', 'DESC']],
            }),
            this.statModel.findOne({ where: { userId: volunteerId } }),
        ]);
        return { logs, totalHours: Number(stats?.totalHours || 0) };
    }

    async getVolunteerActivity(volunteerId: string, activityId: string) {
        const activity = await this.activityModel.findOne({
            where: { id: activityId, assignedToId: volunteerId },
        });
        if (!activity) throw new NotFoundException('Activity not found or not assigned to you');
        return activity;
    }

    async getAdminActivities(chapterId?: string) {
        return this.activityModel.findAll({
            where: chapterId ? { chapterId } : undefined,
            include: [
                { model: User, as: 'volunteer', attributes: ['id', 'firstName', 'lastName', 'email', 'chapterId'] },
                { model: Chapter, attributes: ['id', 'name'] },
            ],
            order: [['dueDate', 'ASC']],
        });
    }

    async getAdminActivity(activityId: string, chapterId?: string) {
        const activity = await this.activityModel.findByPk(activityId, {
            include: [{ model: User, as: 'volunteer', attributes: ['id', 'firstName', 'lastName', 'email', 'chapterId'] }],
        });
        if (!activity) throw new NotFoundException('Activity not found');
        this.assertActivityChapter(activity, chapterId);
        return activity;
    }

    async updateAdminActivity(activityId: string, dto: UpdateActivityDto, chapterId?: string) {
        if (!Object.keys(dto).length) throw new BadRequestException('At least one activity field must be provided');

        const activity = await this.activityModel.findByPk(activityId);
        if (!activity) throw new NotFoundException('Activity not found');
        this.assertActivityChapter(activity, chapterId);

        const previousAssigneeId = activity.assignedToId;
        const previousStatus = activity.status;
        const previousHours = activity.estimatedHours;
        const previousPoints = activity.impactPoints;
        const assigneeWasProvided = Object.prototype.hasOwnProperty.call(dto, 'assignedToId');
        const nextAssigneeId = assigneeWasProvided ? dto.assignedToId : previousAssigneeId;
        const nextVolunteer = nextAssigneeId && nextAssigneeId !== previousAssigneeId
            ? await this.userModel.findByPk(nextAssigneeId)
            : undefined;

        if (nextAssigneeId && nextAssigneeId !== previousAssigneeId) {
            if (!nextVolunteer) throw new NotFoundException('Volunteer not found');
            this.assertVolunteerAssignee(nextVolunteer);
            if (nextVolunteer.chapterId !== activity.chapterId) {
                throw new ForbiddenException('You can only assign activities to volunteers in the activity chapter.');
            }
        }
        const nextStatus = dto.status ?? previousStatus;
        if (nextStatus === ActivityStatus.COMPLETED && !nextAssigneeId) {
            throw new BadRequestException('An activity must be assigned to a volunteer before it can be completed.');
        }

        if (dto.dueDate !== undefined) activity.dueDate = new Date(dto.dueDate);
        if (dto.title !== undefined) activity.title = dto.title;
        if (dto.description !== undefined) activity.description = dto.description;
        if (dto.estimatedHours !== undefined) activity.estimatedHours = dto.estimatedHours;
        if (dto.impactPoints !== undefined) activity.impactPoints = dto.impactPoints;
        if (dto.status !== undefined) activity.status = dto.status;
        if (assigneeWasProvided) activity.assignedToId = dto.assignedToId ?? null;
        await activity.save();

        const wasCompleted = previousStatus === ActivityStatus.COMPLETED;
        const isCompleted = activity.status === ActivityStatus.COMPLETED;
        const completionValuesChanged = previousAssigneeId !== activity.assignedToId
            || previousHours !== activity.estimatedHours
            || previousPoints !== activity.impactPoints;
        if (wasCompleted && (!isCompleted || completionValuesChanged) && previousAssigneeId) {
            await this.adjustPointsAndHours(previousAssigneeId, previousHours, previousPoints, -1);
        }
        if (isCompleted && (!wasCompleted || completionValuesChanged) && activity.assignedToId) {
            await this.adjustPointsAndHours(activity.assignedToId, activity.estimatedHours, activity.impactPoints, 1);
        }

        if (nextVolunteer) {
            await this.mailService.sendVolunteerActivityAssignmentEmail(
                nextVolunteer.email,
                nextVolunteer.firstName || 'Volunteer',
                activity.title,
                activity.description,
                activity.dueDate,
                activity.estimatedHours,
            );
            await this.notifyActivityAssignment(nextVolunteer, activity.title);
        }

        return activity;
    }

    async deleteAdminActivity(activityId: string, chapterId?: string) {
        const activity = await this.activityModel.findByPk(activityId);
        if (!activity) throw new NotFoundException('Activity not found');
        this.assertActivityChapter(activity, chapterId);
        if (activity.status === ActivityStatus.COMPLETED) {
            await this.adjustPointsAndHours(activity.assignedToId, activity.estimatedHours, activity.impactPoints, -1);
        }
        await activity.destroy();
        return { message: 'Activity deleted' };
    }

    private assertActivityChapter(activity: VolunteerActivity, chapterId?: string) {
        if (chapterId && activity.chapterId !== chapterId) {
            throw new ForbiddenException('You can only manage activities in your assigned chapter.');
        }
    }

    private assertVolunteerAssignee(user: User) {
        const flags = user.flags as unknown;
        const isVolunteer = Array.isArray(flags)
            ? flags.includes(AccountFlags.VOLUNTEER)
            : typeof flags === 'string' && flags.includes(AccountFlags.VOLUNTEER);
        if (!isVolunteer) throw new BadRequestException('Activities can only be assigned to approved volunteers.');
    }

    private async notifyActivityAssignment(volunteer: User, title: string) {
        await this.notificationsService.create(
            volunteer.id,
            NotificationType.VOLUNTEER_ACTIVITY,
            'New Activity Assigned',
            `You have been assigned the activity: ${title}`,
        );
    }

    async updateActivityStatus(volunteerId: string, activityId: string, dto: UpdateActivityStatusDto) {
        const activity = await this.activityModel.findOne({ where: { id: activityId, assignedToId: volunteerId } });
        if (!activity) throw new NotFoundException('Activity not found or not assigned to you');

        if (activity.status === ActivityStatus.COMPLETED) {
            throw new BadRequestException('Activity already completed');
        }

        activity.status = dto.status;
        if (dto.declineReason) activity.declineReason = dto.declineReason;
        await activity.save();

        if (dto.status === ActivityStatus.COMPLETED) {
            await this.adjustPointsAndHours(volunteerId, activity.estimatedHours, activity.impactPoints, 1);
        }

        return { message: `Activity marked as ${dto.status.toLowerCase()}` };
    }

    private async adjustPointsAndHours(userId: string, hours: number, points: number, direction: 1 | -1) {
        await this.statModel.sequelize.transaction(async (transaction) => {
            const stats = await this.statModel.findOne({
                where: { userId },
                transaction,
                lock: transaction.LOCK.UPDATE,
            });
            if (!stats) return;

            stats.totalHours = Math.max(0, Number(stats.totalHours) + direction * hours);
            stats.impactPoints = Math.max(0, stats.impactPoints + direction * points);

            if (stats.impactPoints >= 500) {
                stats.grade = VolunteerGrade.GOLD;
            } else if (stats.impactPoints >= 100) {
                stats.grade = VolunteerGrade.BRONZE;
            } else {
                stats.grade = VolunteerGrade.SILVER;
            }

            await stats.save({ transaction });
        });
    }

    // ─── RESOURCES & ALERTS ────────────────────────────────────────────────────

    async createTrainingResource(adminId: string, dto: CreateTrainingResourceDto) {
        return this.trainingModel.create({ ...dto, createdBy: adminId });
    }

    async assignTrainingResource(volunteerId: string, resourceId: string, chapterId?: string) {
        const [volunteer, resource] = await Promise.all([
            this.userModel.findByPk(volunteerId),
            this.trainingModel.findByPk(resourceId),
        ]);
        if (!volunteer) throw new NotFoundException('Volunteer not found');
        if (!resource) throw new NotFoundException('Training module not found');
        this.assertVolunteerAssignee(volunteer);
        if (chapterId && volunteer.chapterId !== chapterId) {
            throw new ForbiddenException('You can only assign training to volunteers in your assigned chapter.');
        }

        const existingProgress = await this.progressModel.findOne({
            where: { userId: volunteerId, resourceId },
        });
        if (existingProgress) return existingProgress;

        return this.progressModel.create({
            userId: volunteerId,
            resourceId,
            isCompleted: false,
        });
    }

    async getTrainingResources(volunteerId?: string) {
        const resources = await this.trainingModel.findAll({ order: [['createdAt', 'DESC']] });
        if (!volunteerId) return resources;

        const progress = await this.progressModel.findAll({
            where: { userId: volunteerId },
            attributes: ['resourceId', 'isCompleted'],
        });
        const progressByResource = new Map(progress.map((entry) => [entry.resourceId, entry.isCompleted]));
        const assignedResourceIds = new Set(progress.map((entry) => entry.resourceId));
        return resources.map((resource) => ({
            ...resource.toJSON(),
            isCompleted: progressByResource.get(resource.id) ?? false,
            isAssigned: assignedResourceIds.has(resource.id),
        }));
    }

    async getTrainingResource(resourceId: string, volunteerId?: string) {
        const resource = await this.trainingModel.findByPk(resourceId);
        if (!resource) throw new NotFoundException('Training module not found');
        if (!volunteerId) return resource;

        const progress = await this.progressModel.findOne({
            where: { userId: volunteerId, resourceId },
        });
        return {
            ...resource.toJSON(),
            isCompleted: Boolean(progress?.isCompleted),
            isAssigned: Boolean(progress),
        };
    }

    async completeTrainingResource(resourceId: string, volunteerId: string) {
        const resource = await this.trainingModel.findByPk(resourceId);
        if (!resource) throw new NotFoundException('Training module not found');

        const [progress] = await this.progressModel.findOrCreate({
            where: { userId: volunteerId, resourceId },
            defaults: { userId: volunteerId, resourceId, isCompleted: true, completedAt: new Date() },
        });
        if (!progress.isCompleted) {
            progress.isCompleted = true;
            progress.completedAt = new Date();
            await progress.save();
        }
        return { message: 'Training module marked complete', progress };
    }

    async getTrainingStats(chapterId?: string) {
        const resources = await this.trainingModel.findAll({
            order: [['createdAt', 'DESC']]
        });

        const stats = await Promise.all(resources.map(async (resource) => {
            const completedCount = await this.progressModel.count({
                where: { resourceId: resource.id, isCompleted: true },
                include: chapterId ? [{
                    model: User,
                    as: 'user',
                    where: { chapterId },
                    required: true,
                }] : undefined,
            });

            return {
                id: resource.id,
                title: resource.title,
                completions: completedCount,
                mediaCount: resource.mediaUrls?.length || 0,
                itemCount: resource.items?.length || 0,
            };
        }));

        const volunteerWhere: any = { flags: { [Op.contains]: [AccountFlags.VOLUNTEER] } };
        if (chapterId) volunteerWhere.chapterId = chapterId;
        const learnerCount = await this.userModel.count({ where: volunteerWhere });
        const totalCompletions = stats.reduce((total, resource) => total + resource.completions, 0);
        const completionAverage = learnerCount && resources.length
            ? Math.round((totalCompletions / (learnerCount * resources.length)) * 100)
            : 0;

        return { resources: stats, learnerCount, completionAverage };
    }

    async getStats(userId: string) {
        const [pendingActivities, neededRoles] = await Promise.all([
            this.activityModel.count({ where: { assignedToId: userId, status: ActivityStatus.ASSIGNED } }),
            this.roleModel.count({ where: { isActive: true, openUntil: { [Op.gt]: new Date() } } })
        ]);
        return { pendingActivities, neededRoles };
    }

    // ─── ADMIN DASHBOARD ───────────────────────────────────────────────────────

    async getAdminDashboardStats(chapterId?: string) {
        const userWhere: any = { flags: { [Op.contains]: [AccountFlags.VOLUNTEER] } };
        const appWhere: any = { status: ApplicationStatus.PENDING };
        let appInclude: any = undefined;
        let statInclude: any = undefined;

        if (chapterId) {
            userWhere.chapterId = chapterId;
            appInclude = [{
                model: User,
                as: 'user',
                required: false,
            }, {
                model: VolunteerRole,
                as: 'role',
                required: false,
            }];
            appWhere[Op.or] = [
                { '$user.chapterId$': chapterId },
                { '$role.chapterId$': chapterId },
            ];
            statInclude = [{
                model: User,
                as: 'user',
                where: { chapterId },
                required: true,
            }];
        }

        const [totalVolunteers, activeVolunteers, inactiveVolunteers, pendingApplications, onboardingVolunteers, trainingCompletion] = await Promise.all([
            this.userModel.count({ where: userWhere }),
            this.statModel.count({ where: { status: VolunteerStatus.ACTIVE }, include: statInclude }),
            this.statModel.count({
                where: { status: { [Op.in]: [VolunteerStatus.INACTIVE, VolunteerStatus.SUSPENDED] } },
                include: statInclude,
            }),
            this.applicationModel.count({ where: appWhere, include: appInclude }),
            this.statModel.count({ where: { status: VolunteerStatus.TRAINING }, include: statInclude }),
            this.calculateTrainingCompletionRate(chapterId)
        ]);

        return {
            totalVolunteers,
            activeVolunteers,
            inactiveVolunteers,
            pendingApplications,
            onboardingVolunteers,
            trainingCompletionRate: trainingCompletion
        };
    }

    async getAdminVolunteersList(query: { page?: number; limit?: number; search?: string; chapterId?: string; status?: string }) {
        const page = query.page || 1;
        const limit = query.limit || 10;
        const offset = (page - 1) * limit;

        const where: any = { flags: { [Op.contains]: [AccountFlags.VOLUNTEER] } };
        const statWhere: any = {};
        
        if (query.search) {
            where[Op.or] = [
                { firstName: { [Op.iLike]: `%${query.search}%` } },
                { lastName: { [Op.iLike]: `%${query.search}%` } },
                { email: { [Op.iLike]: `%${query.search}%` } },
            ];
        }
        if (query.chapterId) where.chapterId = query.chapterId;
        if (query.status) statWhere.status = query.status;

        const { rows, count } = await this.userModel.findAndCountAll({
            where,
            include: [
                { 
                    model: VolunteerStat,
                    where: Object.keys(statWhere).length > 0 ? statWhere : undefined,
                    required: Object.keys(statWhere).length > 0
                },
                { model: Chapter },
                { model: VolunteerApplication, as: 'applications', limit: 1, order: [['createdAt', 'DESC']] }
            ],
            limit,
            offset,
            order: [['createdAt', 'DESC']]
        });

        return {
            data: rows,
            total: count,
            page,
            totalPages: Math.ceil(count / limit)
        };
    }

    async getAdminApplicationsList(query: { page?: number; limit?: number; search?: string; status?: string, roleId?: string, chapterId?: string }) {
        const page = query.page || 1;
        const limit = query.limit || 10;
        const offset = (page - 1) * limit;

        const where: any = {};
        if (query.status) where.status = query.status;
        if (query.roleId) {
            if (query.chapterId) await this.getRoleById(query.roleId, query.chapterId, true);
            where.roleId = query.roleId;
        }
        
        const userWhere: any = {};
        if (query.search) {
            userWhere[Op.or] = [
                { firstName: { [Op.iLike]: `%${query.search}%` } },
                { lastName: { [Op.iLike]: `%${query.search}%` } },
                { email: { [Op.iLike]: `%${query.search}%` } },
            ];
        }
        if (query.chapterId) {
            where[Op.or] = [
                { '$user.chapterId$': query.chapterId },
                { '$role.chapterId$': query.chapterId },
            ];
        }

        const { rows, count } = await this.applicationModel.findAndCountAll({
            where,
            include: [
                { 
                    model: User, 
                    as: 'user',
                    where: Object.keys(userWhere).length > 0 ? userWhere : undefined,
                    required: Object.keys(userWhere).length > 0
                },
                { model: VolunteerRole, as: 'role', required: false }
            ],
            limit,
            offset,
            order: [['createdAt', 'DESC']]
        });

        return {
            data: rows,
            total: count,
            page,
            totalPages: Math.ceil(count / limit)
        };
    }

    private async calculateTrainingCompletionRate(chapterId?: string) {
        const volunteerWhere: any = { flags: { [Op.contains]: [AccountFlags.VOLUNTEER] } };
        if (chapterId) volunteerWhere.chapterId = chapterId;

        const totalVolunteers = await this.userModel.count({ where: volunteerWhere });
        if (totalVolunteers === 0) return 0;

        const totalResources = await this.trainingModel.count();
        if (totalResources === 0) return 100;

        const progressInclude = chapterId ? [{
            model: User,
            as: 'user',
            where: { chapterId },
            required: true
        }] : undefined;

        const completedRecords = await this.progressModel.count({
            where: { isCompleted: true },
            include: progressInclude
        });
        
        const rate = (completedRecords / (totalVolunteers * totalResources)) * 100;
        return Math.round(rate);
    }

    // ─── VOLUNTEER PROFILE (Admin detail view) ─────────────────────────────────

    async getVolunteerProfile(volunteerId: string, chapterId?: string) {
        const user = await this.userModel.findByPk(volunteerId, {
            attributes: ['id', 'firstName', 'lastName', 'email', 'profilePicture', 'chapterId', 'createdAt'],
            include: [{ 
                model: VolunteerStat,
                include: [{ model: VolunteerRole, as: 'currentRole' }]
            }],
        });
        if (!user) throw new NotFoundException('Volunteer not found');
        if (chapterId && user.chapterId !== chapterId) {
            throw new ForbiddenException('You can only access volunteers in your assigned chapter.');
        }

        const [applications, activities, feedback] = await Promise.all([
            this.applicationModel.findAll({
                where: { userId: volunteerId },
                include: [{ model: VolunteerRole }],
                order: [['createdAt', 'DESC']],
            }),
            this.activityModel.findAll({
                where: { assignedToId: volunteerId },
                order: [['dueDate', 'DESC']],
                limit: 10,
            }),
            this.feedbackModel.findAll({
                where: { volunteerId },
                include: [{ model: User, as: 'reviewer', attributes: ['id', 'firstName', 'lastName', 'profilePicture'] }],
                order: [['createdAt', 'DESC']],
                limit: 10,
            }),
        ]);

        return {
            user,
            stats: (user as any).volunteerStat ?? null,
            applications,
            recentActivities: activities,
            feedback,
        };
    }

    async addFeedback(
        reviewerId: string,
        volunteerId: string,
        payload: { rating: number; comment: string; eventLabel?: string },
        chapterId?: string,
    ) {
        const volunteer = await this.userModel.findByPk(volunteerId);
        if (!volunteer) throw new NotFoundException('Volunteer not found');
        if (chapterId && volunteer.chapterId !== chapterId) {
            throw new ForbiddenException('You can only manage volunteers in your assigned chapter.');
        }

        if (payload.rating < 1 || payload.rating > 5) {
            throw new BadRequestException('Rating must be between 1 and 5');
        }

        const feedback = await this.feedbackModel.create({
            volunteerId,
            reviewerId,
            rating: payload.rating,
            comment: payload.comment,
            eventLabel: payload.eventLabel,
        } as any);

        // Recompute rolling average on the stat row
        const allFeedback = await this.feedbackModel.findAll({ where: { volunteerId } });
        const avg = allFeedback.reduce((sum, f) => sum + f.rating, 0) / allFeedback.length;
        const stats = await this.statModel.findOne({ where: { userId: volunteerId } });
        if (stats) {
            stats.rating = Math.round(avg * 10) / 10;
            stats.ratingCount = allFeedback.length;
            await stats.save();
        }

        return feedback;
    }

    async getVolunteerFeedback(volunteerId: string, page = 1, limit = 5, chapterId?: string) {
        if (chapterId) {
            const volunteer = await this.userModel.findByPk(volunteerId, { attributes: ['id', 'chapterId'] });
            if (!volunteer) throw new NotFoundException('Volunteer not found');
            if (volunteer.chapterId !== chapterId) {
                throw new ForbiddenException('You can only access volunteers in your assigned chapter.');
            }
        }
        const offset = (page - 1) * limit;
        const { rows, count } = await this.feedbackModel.findAndCountAll({
            where: { volunteerId },
            include: [{ model: User, as: 'reviewer', attributes: ['id', 'firstName', 'lastName', 'profilePicture'] }],
            order: [['createdAt', 'DESC']],
            limit,
            offset,
        });
        return { data: rows, total: count, page, totalPages: Math.ceil(count / limit) };
    }

    async updateVolunteerStats(
        volunteerId: string,
        payload: Partial<VolunteerStat>,
        chapterId?: string,
    ) {
        if (chapterId) {
            const volunteer = await this.userModel.findByPk(volunteerId);
            if (!volunteer) throw new NotFoundException('Volunteer not found');
            if (volunteer.chapterId !== chapterId) {
                throw new ForbiddenException('You can only manage volunteers in your assigned chapter.');
            }
            if (payload.currentRoleId) {
                await this.getRoleById(payload.currentRoleId, chapterId, true);
            }
        }
        const [stats] = await this.statModel.findOrCreate({ where: { userId: volunteerId } });
        const oldRoleId = stats.currentRoleId;
        const oldGrade = stats.grade;

        Object.assign(stats, payload);
        await stats.save();

        // If role or grade changes, notify
        if ((payload.currentRoleId && payload.currentRoleId !== oldRoleId) || (payload.grade && payload.grade !== oldGrade)) {
            const user = await this.userModel.findByPk(volunteerId);
            if (user) {
                let roleName = 'Updated Role';
                if (payload.currentRoleId) {
                    const role = await this.roleModel.findByPk(payload.currentRoleId);
                    roleName = role?.name || roleName;
                }

                await this.notificationsService.create(
                    user.id,
                    NotificationType.VOLUNTEER_ROLE,
                    'Strategic Role Assignment',
                    `You have been assigned the role: ${roleName}`
                );
            }
        }

        return stats;
    }
}
