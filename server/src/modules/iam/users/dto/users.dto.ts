import { IsString, IsOptional, IsEnum, IsArray, IsBoolean, IsEmail, IsNotEmpty, ValidateIf } from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { SystemRole, AccountFlags, ConnectionPreference, CommunityTier } from '../../enums/roles.enum';

export class UpdateUserDto {
    @ApiProperty({ required: false })
    @IsString()
    @IsOptional()
    firstName?: string;

    @ApiProperty({ required: false })
    @IsString()
    @IsOptional()
    lastName?: string;

    @ApiProperty({ required: false })
    @IsString()
    @IsOptional()
    email?: string;

    @ApiProperty({ required: false })
    @IsString()
    @IsOptional()
    phoneNumber?: string;

    @ApiProperty({ required: false })
    @IsString()
    @IsOptional()
    professionTitle?: string;

    @ApiProperty({ required: false })
    @IsString()
    @IsOptional()
    location?: string;

    @ApiProperty({ required: false })
    @IsString()
    @IsOptional()
    countryOfOrigin?: string;

    @ApiProperty({ required: false })
    @IsString()
    @IsOptional()
    countryOfResidence?: string;

    @ApiProperty({ required: false })
    @IsString()
    @IsOptional()
    dateOfBirth?: string;

    @ApiProperty({ description: 'The new system role for the user', enum: SystemRole, required: false })
    @IsEnum(SystemRole)
    @IsOptional()
    systemRole?: SystemRole;

    @ApiProperty({ description: 'The community membership tier', enum: CommunityTier, required: false })
    @IsEnum(CommunityTier)
    @IsOptional()
    communityTier?: CommunityTier;

    @ApiProperty({ description: 'Array of account flags/permissions', enum: [AccountFlags], isArray: true, required: false })
    @IsArray()
    @IsEnum(AccountFlags, { each: true })
    @IsOptional()
    flags?: AccountFlags[];

    @ApiProperty({ description: 'ID of the regional chapter they belong to', required: false })
    @IsString()
    @IsOptional()
    chapterId?: string;

    @ApiProperty({ description: 'Whether the user account is active/suspended', required: false })
    @IsBoolean()
    @IsOptional()
    isActive?: boolean;
}

export class UpdateProfileDto {
    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    firstName?: string;

    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    lastName?: string;

    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    countryOfOrigin?: string;

    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    countryOfResidence?: string;

    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    dateOfBirth?: string;

    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    professionTitle?: string;

    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    industryId?: string;

    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    professionalHighlight?: string;

    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    companyName?: string;

    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    expertise?: string;

    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    profilePicture?: string;

    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    chapterId?: string;

    @ApiProperty({ enum: ConnectionPreference, required: false })
    @IsEnum(ConnectionPreference)
    @IsOptional()
    connectionPreference?: ConnectionPreference;

    @ApiProperty({ required: false, type: [String], description: 'Array of interest IDs' })
    @IsArray() @IsString({ each: true })
    @IsOptional()
    interests?: string[];

    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    businessName?: string;

    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    businessRole?: string;

    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    businessProfileLink?: string;

    @ApiProperty({ required: false })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    linkedInProfileUrl?: string;

    @ApiProperty({ required: false })
    @IsBoolean() @IsOptional()
    hasAutoPayEnabled?: boolean;

    @ApiProperty({ required: false, description: 'E.164 phone number, or empty to clear' })
    @ValidateIf((_, v) => v !== null && v !== undefined)
    @IsString() @IsOptional()
    phone?: string | null;

    @ApiProperty({ required: false })
    @Transform(({ value }) => value === true || value === 'true')
    @IsBoolean() @IsOptional()
    emailConsent?: boolean;

    @ApiProperty({ required: false })
    @Transform(({ value }) => value === true || value === 'true')
    @IsBoolean() @IsOptional()
    smsConsent?: boolean;

    @ApiProperty({ required: false })
    @IsString() @IsOptional()
    consentTextVersion?: string;
}

export class CreateUserWithPasswordDto {
    @ApiProperty()
    @IsEmail()
    email: string;

    @ApiProperty()
    @IsString()
    @IsNotEmpty()
    firstName: string;

    @ApiProperty()
    @IsString()
    @IsNotEmpty()
    lastName: string;

    @ApiProperty({ required: false, enum: SystemRole })
    @IsOptional()
    @IsEnum(SystemRole)
    systemRole?: SystemRole;

    @ApiProperty({ required: false, enum: CommunityTier })
    @IsOptional()
    @IsEnum(CommunityTier)
    communityTier?: CommunityTier;

    @ApiProperty({ required: false })
    @IsOptional()
    @IsString()
    phoneNumber?: string;

    @ApiProperty({ required: false })
    @IsOptional()
    @IsString()
    professionTitle?: string;

    @ApiProperty({ required: false })
    @IsOptional()
    @IsString()
    location?: string;

    @ApiProperty({ required: false })
    @IsOptional()
    @IsString()
    chapterId?: string;
}
