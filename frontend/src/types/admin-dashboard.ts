export interface AdminDashboardOverview {
    kpis: {
        totalMembers: DashboardKpi;
        activeSubscriptions: DashboardKpi;
        monthlyRevenue: DashboardKpi;
        volunteerCount: DashboardKpi;
    };
    communityGrowth: {
        labels: string[];
        data: number[];
    };
    subscriberBreakdown: {
        freeTier: string;
        ubuntuTier: string;
        imaniTier: string;
        kiongoziTier: string;
    };
    activities: {
        type: 'NEW_MEMBER' | 'NEW_POST' | 'MODERATION_FLAG';
        title: string;
        desc: string;
        time: string;
    }[];
    moderationItems: {
        id: string | number;
        user: {
            name: string;
            initials: string;
            tier: string;
            profilePicture?: string | null;
        };
        issue?: string;
        time: string;
    }[];
}

interface DashboardKpi {
    value: string;
    trend: string;
    trendType: 'up' | 'neutral';
}
