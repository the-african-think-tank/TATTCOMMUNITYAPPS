import { ForbiddenException } from '@nestjs/common';
import { Post } from '../feed/entities/post.entity';
import { PostComment } from '../feed/entities/post-comment.entity';
import { PostLike } from '../feed/entities/post-like.entity';
import { User } from '../iam/entities/user.entity';
import { SystemRole } from '../iam/enums/roles.enum';
import { VolunteerApplication } from '../volunteers/entities/volunteer-application.entity';
import { VolunteerRole } from '../volunteers/entities/volunteer-role.entity';
import { ChapterActivity } from './entities/chapter-activity.entity';
import { Chapter } from './entities/chapter.entity';
import { ChaptersService } from './chapters.service';

describe('ChaptersService regional chapter access', () => {
    const service = new ChaptersService(
        Chapter,
        ChapterActivity,
        User,
        Post,
        PostLike,
        PostComment,
        VolunteerApplication,
        VolunteerRole,
    );

    it('allows an assigned associate regional director', () => {
        const chapter = Object.assign(Object.create(Chapter.prototype), {
            id: 'chapter-1',
            regionalManagerId: 'director-1',
            associateRegionalDirectorId: 'associate-1',
        });
        const viewer = Object.assign(Object.create(User.prototype), {
            id: 'associate-1',
            systemRole: SystemRole.REGIONAL_ADMIN,
        });

        expect(() => service.assertRegionalChapterAccess(chapter, viewer)).not.toThrow();
    });

    it('does not let a stale chapterId override another director assignment', () => {
        const chapter = Object.assign(Object.create(Chapter.prototype), {
            id: 'chapter-1',
            regionalManagerId: 'director-1',
        });
        const viewer = Object.assign(Object.create(User.prototype), {
            id: 'another-admin',
            chapterId: 'chapter-1',
            systemRole: SystemRole.REGIONAL_ADMIN,
        });

        expect(() => service.assertRegionalChapterAccess(chapter, viewer)).toThrow(ForbiddenException);
    });

    it('allows legacy chapterId assignment when the chapter has no director assignment', () => {
        const chapter = Object.assign(Object.create(Chapter.prototype), { id: 'chapter-1' });
        const viewer = Object.assign(Object.create(User.prototype), {
            id: 'legacy-admin',
            chapterId: 'chapter-1',
            systemRole: SystemRole.REGIONAL_ADMIN,
        });

        expect(() => service.assertRegionalChapterAccess(chapter, viewer)).not.toThrow();
    });
});
