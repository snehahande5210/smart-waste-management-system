import type { Logger } from '../../common/logger.js';
import type { OpsRepository } from './repository.js';
import type { OpsReport } from './types.js';

export function createOpsService(options: {
  repository: OpsRepository;
  logger: Logger;
}) {
  const { repository, logger } = options;

  return {
    buildReport(): OpsReport {
      const report: OpsReport = {
        generatedAt: new Date().toISOString(),
        bins: repository.getBinsSnapshot(),
        complaints: repository.getComplaintsSummary(),
        collections: repository.getCollectionsSnapshot(),
        dispatch: repository.getDispatchSummary(),
        recycling: repository.getRecyclingSummary(),
        notificationsUnread: repository.getUnreadStaffNotifications(),
        trends: repository.getTrends(),
      };
      logger.debug('Municipal operations report generated', {
        binsTotal: report.bins.total,
        complaintsTotal: report.complaints.total,
        dispatchTotal: report.dispatch.total,
      });
      return report;
    },
  };
}

export type OpsService = ReturnType<typeof createOpsService>;
