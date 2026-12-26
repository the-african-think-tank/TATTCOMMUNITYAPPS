import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsString, IsNotEmpty, IsInt, IsArray, IsUUID, IsDateString, IsOptional, IsBoolean, IsEnum, IsNumber, Min, Max, MinLength, IsUrl, ValidateNested } from 'class-validator';
import { ApplicationStatus } from '../entities/volunteer-application.entity';
import { ActivityStatus } from '../entities/volunteer-activity.entity';
import { VolunteerGrade, VolunteerStatus } from '../entities/volunteer-stat.entity';
import { VolunteerWorkMode } from '../entities/volunteer-role.entity';

export class CreateVolunteerRoleDto {
    @ApiProperty({ example: 'Youth Mentor' })
    @IsString() @IsNotEmpty()
    name: string;

    @ApiProperty({ example: 'Accra, Ghana' })
    @IsString() @IsNotEmpty()
    location: string;

    @ApiProperty({ example: 'uuid-of-chapter' })
    @IsUUID() @IsNotEmpty()
    chapterId: string;

    @ApiProperty({ example: 4 })
    @IsInt() @Min(1) @IsNotEmpty()
    weeklyHours: number;

    @ApiProperty({ example: 6, minimum: 1, maximum: 12 })
    @IsInt() @Min(1) @Max(12) @IsNotEmpty()
    durationMonths: number;

    @ApiProperty({ example: 'Support local youth in their career development.' })
    @IsString() @IsNotEmpty()
    description: string;

    @ApiProperty({ example: ['Hold weekly sessions', 'Review resumes'] })
    @IsArray() @IsString({ each: true })
    responsibilities: string[];

    @ApiProperty({ example: ['Communication', 'Career Coaching'] })
    @IsArray() @IsString({ each: true })
    requiredSkills: string[];

    @ApiProperty({ example: '2026-12-31' })
    @IsDateString() @IsNotEmpty()
    openUntil: string;

    @ApiPropertyOptional({ example: 'Lead' })
    @IsString() @IsOptional()
    grade?: string;

    @ApiPropertyOptional({ enum: VolunteerWorkMode })
    @IsEnum(VolunteerWorkMode) @IsOptional()
    workMode?: VolunteerWorkMode;

    @ApiPropertyOptional()
    @IsBoolean() @IsOptional()
    isDraft?: boolean;

    @ApiPropertyOptional()
    @IsBoolean() @IsOptional()
    isActive?: boolean;
}

export class UpdateVolunteerRoleDto {
    @ApiPropertyOptional()
    @IsString() @IsOptional()
    name?: string;

    @ApiPropertyOptional()
    @IsString() @IsOptional()
    location?: string;

    @ApiPropertyOptional()
    @IsUUID() @IsOptional()
    chapterId?: string;

    @ApiPropertyOptional({ enum: VolunteerWorkMode })
    @IsEnum(VolunteerWorkMode) @IsOptional()
    workMode?: VolunteerWorkMode;

    @ApiPropertyOptional()
    @IsInt() @Min(1) @IsOptional()
    weeklyHours?: number;

    @ApiPropertyOptional({ maximum: 12 })
    @IsInt() @Min(1) @Max(12) @IsOptional()
    durationMonths?: number;

    @ApiPropertyOptional()
    @IsString() @IsOptional()
    description?: string;

    @ApiPropertyOptional({ type: [String] })
    @IsArray() @IsString({ each: true }) @IsOptional()
    responsibilities?: string[];

    @ApiPropertyOptional({ type: [String] })
    @IsArray() @IsString({ each: true }) @IsOptional()
    requiredSkills?: string[];

    @ApiPropertyOptional()
    @IsDateString() @IsOptional()
    openUntil?: string;

    @ApiPropertyOptional()
    @IsString() @IsOptional()
    grade?: string;

    @ApiPropertyOptional()
    @IsBoolean() @IsOptional()
    isDraft?: boolean;

    @ApiPropertyOptional()
    @IsBoolean() @IsOptional()
    isActive?: boolean;
}

export class UpdateVolunteerRoleStatusDto {
    @ApiPropertyOptional()
    @IsBoolean() @IsOptional()
    isDraft?: boolean;

    @ApiPropertyOptional()
    @IsBoolean() @IsOptional()
    isActive?: boolean;
}

export class ApplyVolunteerDto {
    @ApiPropertyOptional({ example: 'uuid-of-role' })
    @IsUUID() @IsOptional()
    roleId?: string;

    @ApiProperty({ example: ['Project Management', 'Public Speaking'] })
    @IsArray() @IsString({ each: true })
    interestsAndSkills: string[];

    @ApiProperty({ example: { monday: ['09:00-12:00'] } })
    @IsNotEmpty()
    weeklyAvailability: any;

    @ApiProperty({ example: 10 })
    @IsInt() @IsNotEmpty()
    hoursAvailablePerWeek: number;

    @ApiProperty({ example: 'I want to give back to my community.' })
    @IsString() @IsNotEmpty()
    reasonForApplying: string;

    @ApiPropertyOptional({ example: 'How do I access training?' })
    @IsString() @IsOptional()
    questionsForAdmin?: string;

    @ApiPropertyOptional({ example: '+233 24 000 0000' })
    @IsString() @IsOptional()
    phoneNumber?: string;

    @ApiPropertyOptional({ example: '1995-12-31' })
    @IsDateString() @IsOptional()
    birthDate?: string;

    @ApiPropertyOptional({ example: 'Mentoring' })
    @IsString() @IsOptional()
    serviceAreaInterest?: string;
}

export class UpdateApplicationStatusDto {
    @ApiProperty({ enum: ApplicationStatus })
    @IsEnum(ApplicationStatus)
    status: ApplicationStatus;

    @ApiPropertyOptional()
    @IsDateString() @IsOptional()
    interviewTime?: string;

    @ApiPropertyOptional()
    @IsString() @IsOptional()
    adminNotes?: string;
}

export class CreateActivityDto {
    @ApiProperty({ example: 'Organize Chapter Meetup' })
    @IsString() @IsNotEmpty()
    title: string;

    @ApiProperty({ example: 'Plan and coordinate the next chapter meeting.' })
    @IsString() @IsNotEmpty()
    description: string;

    @ApiProperty({ example: 'uuid-of-chapter' })
    @IsUUID() @IsNotEmpty()
    chapterId: string;

    @ApiProperty({ example: 'uuid-of-volunteer' })
    @IsUUID() @IsNotEmpty()
    assignedToId: string;

    @ApiProperty({ example: '2026-03-15' })
    @IsDateString() @IsNotEmpty()
    dueDate: string;

    @ApiProperty({ example: 5 })
    @IsInt() @IsNotEmpty()
    estimatedHours: number;

    @ApiProperty({ example: 50 })
    @IsInt() @IsNotEmpty()
    impactPoints: number;
}

export class UpdateActivityDto {
    @ApiPropertyOptional({ example: 'Organize Chapter Meetup' })
    @IsString() @IsNotEmpty() @IsOptional()
    title?: string;

    @ApiPropertyOptional({ example: 'Plan and coordinate the next chapter meeting.' })
    @IsString() @IsNotEmpty() @IsOptional()
    description?: string;

    @ApiPropertyOptional({ example: 'uuid-of-volunteer', nullable: true })
    @IsUUID() @IsOptional()
    assignedToId?: string | null;

    @ApiPropertyOptional({ example: '2026-03-15' })
    @IsDateString() @IsOptional()
    dueDate?: string;

    @ApiPropertyOptional({ example: 5 })
    @IsInt() @IsOptional()
    estimatedHours?: number;

    @ApiPropertyOptional({ example: 50 })
    @IsInt() @IsOptional()
    impactPoints?: number;

    @ApiPropertyOptional({ enum: ActivityStatus })
    @IsEnum(ActivityStatus) @IsOptional()
    status?: ActivityStatus;
}

export class UpdateActivityStatusDto {
    @ApiProperty({ enum: ActivityStatus })
    @IsEnum(ActivityStatus)
    status: ActivityStatus;

    @ApiPropertyOptional()
    @IsString() @IsOptional()
    declineReason?: string;
}

export class CreateTrainingResourceDto {
    @ApiProperty({ example: 'Volunteer Handbook' })
    @IsString() @IsNotEmpty()
    title: string;

    @ApiProperty({ example: 'Detailed instructions on platform use.' })
    @IsString() @IsNotEmpty()
    content: string;

    @ApiPropertyOptional({ example: ['https://s3.amazon.com/training.pdf'] })
    @IsArray() @IsString({ each: true }) @IsOptional()
    mediaUrls?: string[];

    @ApiPropertyOptional({ type: () => [TrainingModuleItemDto] })
    @IsArray() @ValidateNested({ each: true }) @Type(() => TrainingModuleItemDto) @IsOptional()
    items?: TrainingModuleItemDto[];
}

export class TrainingModuleItemDto {
    @ApiProperty({ example: 'Volunteer handbook' })
    @IsString() @IsNotEmpty()
    title: string;

    @ApiProperty({ example: 'https://drive.google.com/file/d/example/view' })
    @IsUrl({ protocols: ['https'], require_protocol: true, host_whitelist: ['drive.google.com', 'docs.google.com'] })
    url: string;
}

export class AssignVolunteerTrainingDto {
    @ApiProperty({ example: 'uuid-of-training-resource' })
    @IsUUID()
    resourceId: string;
}

export class LogVolunteerHoursDto {
    @ApiProperty({ example: 2.5, minimum: 0.01, maximum: 24 })
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0.01)
    @Max(24)
    hours: number;

    @ApiProperty({ example: 'Helped coordinate the community workshop.' })
    @IsString()
    @MinLength(3)
    description: string;

    @ApiProperty({ example: '2026-03-15' })
    @IsDateString()
    workedOn: string;
}

export class AddVolunteerFeedbackDto {
    @ApiProperty({ example: 4 })
    @IsInt() @IsNotEmpty()
    rating: number;

    @ApiProperty({ example: 'Great job!' })
    @IsString() @IsNotEmpty()
    comment: string;

    @ApiPropertyOptional({ example: 'Food Drive' })
    @IsString() @IsOptional()
    eventLabel?: string;
}

export class UpdateVolunteerStatsDto {
    @ApiPropertyOptional()
    @IsOptional()
    totalHours?: number;

    @ApiPropertyOptional()
    @IsOptional()
    impactPoints?: number;

    @ApiPropertyOptional()
    @IsOptional()
    eventsCompleted?: number;

    @ApiPropertyOptional()
    @IsOptional()
    attendanceRate?: number;

    @ApiPropertyOptional({ enum: VolunteerGrade })
    @IsEnum(VolunteerGrade)
    @IsOptional()
    grade?: VolunteerGrade;

    @ApiPropertyOptional({ enum: VolunteerStatus })
    @IsEnum(VolunteerStatus)
    @IsOptional()
    status?: VolunteerStatus;

    @ApiPropertyOptional()
    @IsOptional()
    certifications?: any[];

    @ApiPropertyOptional()
    @IsString() @IsOptional()
    phone?: string;

    @ApiPropertyOptional()
    @IsString() @IsOptional()
    languages?: string;

    @ApiPropertyOptional()
    @IsString() @IsOptional()
    emergencyContactName?: string;

    @ApiPropertyOptional()
    @IsString() @IsOptional()
    emergencyContactRelation?: string;

    @ApiPropertyOptional()
    @IsString() @IsOptional()
    emergencyContactPhone?: string;

    @ApiPropertyOptional()
    @IsString() @IsOptional()
    adminNotes?: string;

    @ApiPropertyOptional()
    @IsUUID() @IsOptional()
    currentRoleId?: string;

    @ApiPropertyOptional()
    @IsOptional()
    rating?: number;
}
