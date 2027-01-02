import { User } from '../entities/user.entity';

export async function archiveSoftDeletedUserEmail(userRepository: typeof User, email: string): Promise<void> {
    const user = await userRepository.findOne({
        where: { email },
        paranoid: false,
    });

    if (!user?.deletedAt) return;

    const archivedEmail = `deleted_${email}`;
    const archivedEmailInUse = await userRepository.findOne({
        where: { email: archivedEmail },
        paranoid: false,
    });

    await user.update({
        email: archivedEmailInUse ? `deleted_${user.id}_${email}` : archivedEmail,
    });
}
