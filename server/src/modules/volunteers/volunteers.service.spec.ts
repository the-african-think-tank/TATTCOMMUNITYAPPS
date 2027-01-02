import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { VolunteersService } from './volunteers.service';
import { ActivityStatus } from './entities/volunteer-activity.entity';

describe('VolunteersService activities', () => {
    let service: VolunteersService;
    const roleModel = {
        create: jest.fn(),
        findByPk: jest.fn(),
        findAll: jest.fn(),
        findAndCountAll: jest.fn(),
    };
    const activityModel = {
        create: jest.fn(),
        findAll: jest.fn(),
        findOne: jest.fn(),
        findByPk: jest.fn(),
    };
    const trainingModel = { create: jest.fn(), findAll: jest.fn(), findByPk: jest.fn() };
    const progressModel = { create: jest.fn(), findAll: jest.fn(), findOne: jest.fn(), findOrCreate: jest.fn() };
    const userModel = { findByPk: jest.fn() };
    const statModel = {
        findOne: jest.fn(),
        sequelize: {
            transaction: jest.fn((work: (transaction: { LOCK: { UPDATE: string } }) => Promise<unknown>) =>
                work({ LOCK: { UPDATE: 'UPDATE' } })),
        },
    };
    const hourLogModel = { create: jest.fn(), findAll: jest.fn() };
    const notificationsService = { create: jest.fn() };
    const mailService = { sendVolunteerActivityAssignmentEmail: jest.fn() };
    const broadcastsService = { createSystemBroadcast: jest.fn() };

    beforeEach(() => {
        jest.clearAllMocks();
        service = new VolunteersService(
            roleModel as any,
            {} as any,
            activityModel as any,
            trainingModel as any,
            statModel as any,
            progressModel as any,
            {} as any,
            userModel as any,
            {} as any,
            {} as any,
            notificationsService as any,
            broadcastsService as any,
            mailService as any,
            hourLogModel as any,
        );
        notificationsService.create.mockResolvedValue(undefined);
        broadcastsService.createSystemBroadcast.mockResolvedValue(undefined);
        mailService.sendVolunteerActivityAssignmentEmail.mockResolvedValue(undefined);
    });

    it('saves draft roles as inactive and does not broadcast them', async () => {
        const role = { id: 'role-1', isDraft: true, isActive: false };
        roleModel.create.mockResolvedValue(role);

        await service.createRole('admin-1', {
            name: 'Volunteer Coordinator',
            location: 'Remote',
            chapterId: 'chapter-1',
            weeklyHours: 4,
            durationMonths: 6,
            description: 'Coordinate local volunteers.',
            responsibilities: [],
            requiredSkills: [],
            openUntil: '2026-12-31',
            isDraft: true,
        });

        expect(roleModel.create).toHaveBeenCalledWith(expect.objectContaining({
            isDraft: true,
            isActive: false,
        }));
        expect(broadcastsService.createSystemBroadcast).not.toHaveBeenCalled();
    });

    it('paginates only active, published roles for public role listings', async () => {
        roleModel.findAndCountAll.mockResolvedValue({ rows: [], count: 25 });

        await expect(service.getActiveRoles('chapter-1', 2, 10)).resolves.toEqual({
            data: [],
            total: 25,
            page: 2,
            totalPages: 3,
        });
        expect(roleModel.findAndCountAll).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({ isActive: true, isDraft: false, chapterId: 'chapter-1' }),
            limit: 10,
            offset: 10,
        }));
    });

    it('persists the due date and sends assignment email for the assigned volunteer', async () => {
        const dueDate = '2026-03-15';
        const volunteer = {
            id: 'volunteer-1',
            email: 'volunteer@example.com',
            firstName: 'Ada',
            chapterId: 'chapter-1',
            flags: ['VOLUNTEER'],
        };
        const activity = {
            id: 'activity-1',
            title: 'Chapter meetup',
            description: 'Coordinate the chapter meetup.',
            dueDate: new Date(dueDate),
            estimatedHours: 5,
        };
        userModel.findByPk.mockResolvedValue(volunteer);
        activityModel.create.mockResolvedValue(activity);

        await expect(service.createActivity('admin-1', {
            title: activity.title,
            description: activity.description,
            chapterId: 'chapter-1',
            assignedToId: volunteer.id,
            dueDate,
            estimatedHours: 5,
            impactPoints: 20,
        }, 'chapter-1')).resolves.toBe(activity);

        expect(activityModel.create).toHaveBeenCalledWith(expect.objectContaining({
            dueDate: new Date(dueDate),
            assignedToId: volunteer.id,
        }));
        expect(mailService.sendVolunteerActivityAssignmentEmail).toHaveBeenCalledWith(
            volunteer.email,
            volunteer.firstName,
            activity.title,
            activity.description,
            activity.dueDate,
            activity.estimatedHours,
        );
    });

    it('rejects assignments across chapters', async () => {
        userModel.findByPk.mockResolvedValue({ id: 'volunteer-2', chapterId: 'chapter-2', flags: ['VOLUNTEER'] });

        await expect(service.createActivity('admin-1', {
            title: 'Chapter meetup',
            description: 'Coordinate the chapter meetup.',
            chapterId: 'chapter-1',
            assignedToId: 'volunteer-2',
            dueDate: '2026-03-15',
            estimatedHours: 5,
            impactPoints: 20,
        }, 'chapter-1')).rejects.toBeInstanceOf(ForbiddenException);
        expect(activityModel.create).not.toHaveBeenCalled();
        expect(mailService.sendVolunteerActivityAssignmentEmail).not.toHaveBeenCalled();
    });

    it('rejects assignments to users who are not approved volunteers', async () => {
        userModel.findByPk.mockResolvedValue({ id: 'member-1', chapterId: 'chapter-1', flags: [] });

        await expect(service.createActivity('admin-1', {
            title: 'Chapter meetup',
            description: 'Coordinate the chapter meetup.',
            chapterId: 'chapter-1',
            assignedToId: 'member-1',
            dueDate: '2026-03-15',
            estimatedHours: 5,
            impactPoints: 20,
        }, 'chapter-1')).rejects.toThrow('Activities can only be assigned to approved volunteers.');
        expect(activityModel.create).not.toHaveBeenCalled();
    });

    it('lists assigned activities with the volunteer association rather than templates', async () => {
        activityModel.findAll.mockResolvedValue([]);

        await service.getAdminActivities('chapter-1');

        expect(activityModel.findAll).toHaveBeenCalledWith(expect.objectContaining({
            where: { chapterId: 'chapter-1' },
            include: expect.arrayContaining([expect.objectContaining({ model: expect.anything(), as: 'volunteer' })]),
        }));
    });

    it('reassigns an activity, persists an updated due date, and sends the new assignee email', async () => {
        const save = jest.fn().mockResolvedValue(undefined);
        const activity = {
            id: 'activity-1',
            chapterId: 'chapter-1',
            assignedToId: 'volunteer-1',
            status: ActivityStatus.ASSIGNED,
            title: 'Chapter meetup',
            description: 'Coordinate the meetup.',
            dueDate: new Date('2026-03-10'),
            estimatedHours: 2,
            impactPoints: 20,
            save,
        };
        const nextVolunteer = {
            id: 'volunteer-2',
            chapterId: 'chapter-1',
            email: 'next@example.com',
            firstName: 'Grace',
            flags: ['VOLUNTEER'],
        };
        activityModel.findByPk.mockResolvedValue(activity);
        userModel.findByPk.mockResolvedValue(nextVolunteer);

        await service.updateAdminActivity('activity-1', {
            assignedToId: nextVolunteer.id,
            dueDate: '2026-04-20',
        }, 'chapter-1');

        expect(save).toHaveBeenCalled();
        expect(activity.assignedToId).toBe(nextVolunteer.id);
        expect(activity.dueDate).toEqual(new Date('2026-04-20'));
        expect(mailService.sendVolunteerActivityAssignmentEmail).toHaveBeenCalledWith(
            nextVolunteer.email,
            nextVolunteer.firstName,
            activity.title,
            activity.description,
            activity.dueDate,
            activity.estimatedHours,
        );
    });

    it('unassigns an activity without sending an assignment email', async () => {
        const activity = {
            id: 'activity-1',
            chapterId: 'chapter-1',
            assignedToId: 'volunteer-1',
            status: ActivityStatus.ASSIGNED,
            save: jest.fn().mockResolvedValue(undefined),
        };
        activityModel.findByPk.mockResolvedValue(activity);

        await service.updateAdminActivity('activity-1', { assignedToId: null }, 'chapter-1');

        expect(activity.assignedToId).toBeNull();
        expect(activity.save).toHaveBeenCalled();
        expect(mailService.sendVolunteerActivityAssignmentEmail).not.toHaveBeenCalled();
    });

    it('does not allow completion after unassigning a volunteer activity', async () => {
        const activity = {
            id: 'activity-1',
            chapterId: 'chapter-1',
            assignedToId: 'volunteer-1',
            status: ActivityStatus.ASSIGNED,
            save: jest.fn().mockResolvedValue(undefined),
        };
        activityModel.findByPk.mockResolvedValue(activity);

        await expect(service.updateAdminActivity('activity-1', {
            assignedToId: null,
            status: ActivityStatus.COMPLETED,
        }, 'chapter-1')).rejects.toThrow('An activity must be assigned to a volunteer before it can be completed.');
        expect(activity.save).not.toHaveBeenCalled();
    });

    it('records volunteer hours and increments the total in one transaction', async () => {
        const stats = { totalHours: 4, save: jest.fn().mockResolvedValue(undefined) };
        const log = { id: 'hour-log-1', hours: 2.5 };
        userModel.findByPk.mockResolvedValue({ id: 'volunteer-1', flags: ['VOLUNTEER'] });
        statModel.findOne.mockResolvedValue(stats);
        hourLogModel.create.mockResolvedValue(log);

        await expect(service.logVolunteerHours('volunteer-1', {
            hours: 2.5,
            description: 'Helped at the community workshop.',
            workedOn: '2026-03-15',
        })).resolves.toEqual({ log, totalHours: 6.5 });

        expect(hourLogModel.create).toHaveBeenCalledWith(expect.objectContaining({
            userId: 'volunteer-1',
            hours: 2.5,
            workedOn: '2026-03-15',
        }), { transaction: expect.any(Object) });
        expect(stats.save).toHaveBeenCalledWith({ transaction: expect.any(Object) });
    });

    it('assigns a training module to an approved volunteer once', async () => {
        const progress = { id: 'progress-1', isCompleted: false };
        userModel.findByPk.mockResolvedValue({ id: 'volunteer-1', chapterId: 'chapter-1', flags: ['VOLUNTEER'] });
        trainingModel.findByPk.mockResolvedValue({ id: 'training-1' });
        progressModel.findOne.mockResolvedValue(null);
        progressModel.create.mockResolvedValue(progress);

        await expect(service.assignTrainingResource('volunteer-1', 'training-1', 'chapter-1'))
            .resolves.toBe(progress);

        expect(progressModel.create).toHaveBeenCalledWith({
            userId: 'volunteer-1',
            resourceId: 'training-1',
            isCompleted: false,
        });
    });

    it('marks a training module complete and records its completion time', async () => {
        const progress = {
            id: 'progress-1',
            isCompleted: false,
            completedAt: new Date(0),
            save: jest.fn().mockResolvedValue(undefined),
        };
        trainingModel.findByPk.mockResolvedValue({ id: 'training-1' });
        progressModel.findOrCreate.mockResolvedValue([progress, false]);

        await expect(service.completeTrainingResource('training-1', 'volunteer-1'))
            .resolves.toEqual({ message: 'Training module marked complete', progress });

        expect(progress.isCompleted).toBe(true);
        expect(progress.completedAt).toBeInstanceOf(Date);
        expect(progress.save).toHaveBeenCalled();
    });

    it('prevents a chapter admin from reading another chapter activity', async () => {
        activityModel.findByPk.mockResolvedValue({ id: 'activity-1', chapterId: 'chapter-2' });

        await expect(service.getAdminActivity('activity-1', 'chapter-1'))
            .rejects.toBeInstanceOf(ForbiddenException);
    });

    it('awards completion once and reverses the award when an admin toggles it off', async () => {
        const save = jest.fn().mockResolvedValue(undefined);
        const activity = {
            id: 'activity-1',
            chapterId: 'chapter-1',
            assignedToId: 'volunteer-1',
            status: ActivityStatus.ASSIGNED,
            estimatedHours: 3,
            impactPoints: 25,
            save,
        };
        const stats = {
            totalHours: 0,
            impactPoints: 0,
            save: jest.fn().mockResolvedValue(undefined),
        };
        activityModel.findByPk.mockResolvedValue(activity);
        statModel.findOne.mockResolvedValue(stats);

        await service.updateAdminActivity('activity-1', { status: ActivityStatus.COMPLETED });
        expect(stats.totalHours).toBe(3);
        expect(stats.impactPoints).toBe(25);

        await service.updateAdminActivity('activity-1', { status: ActivityStatus.ASSIGNED });
        expect(stats.totalHours).toBe(0);
        expect(stats.impactPoints).toBe(0);
        expect(stats.save).toHaveBeenCalledTimes(2);
    });

    it('returns not found when a volunteer requests someone else’s activity', async () => {
        activityModel.findOne.mockResolvedValue(null);

        await expect(service.getVolunteerActivity('volunteer-1', 'activity-1'))
            .rejects.toBeInstanceOf(NotFoundException);
    });
});
