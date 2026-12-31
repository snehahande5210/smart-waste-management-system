import crypto from 'node:crypto';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors.js';
import type { Logger } from '../../common/logger.js';
import type { RecordNotificationInput } from '../notifications/types.js';
import type { PublicUser } from '../auth/types.js';
import type { ComplaintsRepository } from './repository.js';
import type {
  AssignableStaffMember,
  ComplaintsSummary,
  ComplaintStatus,
  CreateComplaintInput,
  ListComplaintsQuery,
  PublicComplaintDetail,
  PublicComplaintTicket,
  StaffComplaintDetail,
  StaffComplaintRecord,
  TriageComplaintInput,
} from './types.js';

const TERMINAL_STATUSES = new Set<ComplaintStatus>(['Resolved', 'Rejected']);

function generateTicketNo(): string {
  const num = 5000 + crypto.randomInt(0, 4999);
  const suffix = crypto.randomBytes(1).toString('hex').toUpperCase();
  return `CMP-${num}${suffix}`;
}

export function createComplaintsService(options: {
  repository: ComplaintsRepository;
  logger: Logger;
  notify?: (input: RecordNotificationInput) => void;
}) {
  const { repository, logger } = options;
  const notify = options.notify ?? (() => undefined);

  function toPublicTicket(row: StaffComplaintRecord): PublicComplaintTicket {
    return {
      id: row.id,
      ticketNo: row.ticketNo,
      category: row.category,
      severity: row.severity,
      status: row.status,
      location: row.location,
      zone: row.zone,
      summary: row.summary,
      binCode: row.binCode,
      reportedVia: row.reportedVia,
      assignedToName: row.assignedToName,
      resolutionNote: row.resolutionNote,
      triagedAt: row.triagedAt,
      dispatchedAt: row.dispatchedAt,
      resolvedAt: row.resolvedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  return {
    getSummaryAndRecent(): { summary: ComplaintsSummary; recent: PublicComplaintTicket[] } {
      return {
        summary: repository.getSummary(),
        recent: repository.listRecentPublic(4),
      };
    },

    listAssignableStaff(): AssignableStaffMember[] {
      return repository.listAssignableStaff();
    },

    submitComplaint(
      input: CreateComplaintInput,
      reporterUser: PublicUser | null,
    ): PublicComplaintTicket {
      let binId: number | null = null;
      let zone = input.zone;
      let location = input.location;

      if (input.binCode) {
        const bin = repository.findBinByCode(input.binCode);
        if (!bin) {
          throw new BadRequestError(`Smart bin "${input.binCode}" was not found`);
        }
        binId = bin.id;
        zone = input.zone || bin.zone;
        location = input.location || bin.location;
      }

      const nowIso = new Date().toISOString();
      const ticket = repository.createComplaint({
        ticketNo: generateTicketNo(),
        category: input.category,
        severity: input.severity,
        location,
        zone,
        summary: input.summary,
        binId,
        reportedByUserId: reporterUser?.id ?? null,
        reportedVia: input.reportedVia,
        reporterContact: input.reporterContact,
        timestamp: nowIso,
      });

      logger.info('Complaint submitted', {
        ticketNo: ticket.ticketNo,
        category: ticket.category,
        severity: ticket.severity,
        binCode: ticket.binCode,
        reportedByUserId: reporterUser?.id ?? null,
      });

      notify({
        module: 'complaints',
        type: 'COMPLAINT_SUBMITTED',
        severity: ticket.severity === 'High' ? 'high' : ticket.severity === 'Medium' ? 'medium' : 'low',
        title: `New complaint ticket ${ticket.ticketNo}`,
        message: `${ticket.category} reported at ${ticket.location} (${ticket.zone}) via ${ticket.reportedVia}.`,
        audience: 'staff',
      });

      return ticket;
    },

    trackTicket(ticketNo: string): PublicComplaintDetail {
      const row = repository.findRawByTicketNo(ticketNo);
      if (!row) {
        throw new NotFoundError(`Complaint ticket "${ticketNo}" was not found`);
      }
      const events = repository.listEvents(row.id);
      return {
        id: row.id,
        ticketNo: row.ticket_no,
        category: row.category,
        severity: row.severity,
        status: row.status,
        location: row.location,
        zone: row.zone,
        summary: row.summary,
        binCode: row.bin_code,
        reportedVia: row.reported_via,
        assignedToName: row.assigned_to_name,
        resolutionNote: row.resolution_note,
        triagedAt: row.triaged_at,
        dispatchedAt: row.dispatched_at,
        resolvedAt: row.resolved_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        events,
      };
    },

    listCitizenComplaints(userId: number): PublicComplaintTicket[] {
      return repository.listForCitizen(userId);
    },

    listStaffComplaints(
      query: ListComplaintsQuery,
      actor: PublicUser,
    ): { complaints: StaffComplaintRecord[]; summary: ComplaintsSummary } {
      const includeContact = actor.role === 'admin' || actor.role === 'operator';
      return {
        complaints: repository.listForStaff(query, includeContact),
        summary: repository.getSummary(),
      };
    },

    getComplaintDetailForUser(
      complaintId: number,
      actor: PublicUser,
    ): StaffComplaintDetail | PublicComplaintDetail {
      const row = repository.findRawById(complaintId);
      if (!row) {
        throw new NotFoundError('Complaint not found');
      }

      const isStaff =
        actor.role === 'admin' || actor.role === 'operator' || actor.role === 'worker';
      const isOwner = row.reported_by_user_id === actor.id;

      if (!isStaff && !isOwner) {
        throw new ForbiddenError('You do not have permission to view this complaint');
      }

      const events = repository.listEvents(row.id);
      const base: StaffComplaintRecord = {
        id: row.id,
        ticketNo: row.ticket_no,
        category: row.category,
        severity: row.severity,
        status: row.status,
        location: row.location,
        zone: row.zone,
        summary: row.summary,
        binId: row.bin_id,
        binCode: row.bin_code,
        reportedByUserId: row.reported_by_user_id,
        reportedByName: row.reported_by_name,
        reportedVia: row.reported_via,
        reporterContact:
          actor.role === 'admin' || actor.role === 'operator' ? row.reporter_contact : null,
        assignedToUserId: row.assigned_to_user_id,
        assignedToName: row.assigned_to_name,
        resolutionNote: row.resolution_note,
        triagedAt: row.triaged_at,
        dispatchedAt: row.dispatched_at,
        resolvedAt: row.resolved_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };

      if (!isStaff) {
        return { ...toPublicTicket(base), events };
      }
      return { ...base, events };
    },

    triageComplaint(
      complaintId: number,
      patch: TriageComplaintInput,
      actor: PublicUser,
    ): StaffComplaintDetail {
      const existing = repository.findRawById(complaintId);
      if (!existing) {
        throw new NotFoundError('Complaint not found');
      }

      if (
        patch.status &&
        TERMINAL_STATUSES.has(existing.status) &&
        patch.status !== existing.status
      ) {
        throw new ConflictError(`Cannot change status of a ${existing.status} complaint`);
      }

      const nowIso = new Date().toISOString();
      const updated = repository.updateTriage({
        id: complaintId,
        status: patch.status,
        severity: patch.severity,
        resolutionNote: patch.resolutionNote,
        timestamp: nowIso,
      });

      if (patch.status && patch.status !== existing.status) {
        repository.addEvent({
          complaintId,
          eventType: 'STATUS_CHANGED',
          actorUserId: actor.id,
          message: `Status changed from ${existing.status} to ${patch.status}${patch.resolutionNote ? ` — ${patch.resolutionNote}` : ''}.`,
          createdAt: nowIso,
        });

        if (patch.status === 'Resolved' || patch.status === 'Rejected') {
          notify({
            module: 'complaints',
            type: patch.status === 'Resolved' ? 'COMPLAINT_RESOLVED' : 'COMPLAINT_REJECTED',
            severity: patch.status === 'Resolved' ? 'low' : 'medium',
            title: `Ticket ${updated.ticketNo} ${patch.status.toLowerCase()}`,
            message:
              patch.status === 'Resolved'
                ? `Your complaint ${updated.ticketNo} (${updated.category}) was resolved. ${patch.resolutionNote ?? ''}`.trim()
                : `Complaint ${updated.ticketNo} (${updated.category}) was closed as rejected. ${patch.resolutionNote ?? ''}`.trim(),
            audience: 'citizens',
            recipientUserId: existing.reported_by_user_id ?? null,
          });
        }
      }
      if (patch.severity && patch.severity !== existing.severity) {
        repository.addEvent({
          complaintId,
          eventType: 'SEVERITY_CHANGED',
          actorUserId: actor.id,
          message: `Severity changed from ${existing.severity} to ${patch.severity}.`,
          createdAt: nowIso,
        });
      }

      logger.info('Complaint triaged', {
        ticketNo: updated.ticketNo,
        status: updated.status,
        actorUserId: actor.id,
      });

      return { ...updated, events: repository.listEvents(complaintId) };
    },

    assignComplaint(
      complaintId: number,
      staffUserId: number,
      actor: PublicUser,
    ): StaffComplaintDetail {
      const existing = repository.findRawById(complaintId);
      if (!existing) {
        throw new NotFoundError('Complaint not found');
      }
      if (TERMINAL_STATUSES.has(existing.status)) {
        throw new ConflictError(`Cannot assign a ${existing.status} complaint`);
      }

      const assignee = repository.findAssignableStaffById(staffUserId);
      if (!assignee) {
        throw new BadRequestError('Selected staff member was not found or is inactive');
      }

      const nowIso = new Date().toISOString();
      const updated = repository.assignStaff(complaintId, assignee.id, nowIso);
      repository.addEvent({
        complaintId,
        eventType: 'ASSIGNED',
        actorUserId: actor.id,
        message: `Assigned to ${assignee.fullName} (${assignee.role}).`,
        createdAt: nowIso,
      });

      logger.info('Complaint assigned', {
        ticketNo: updated.ticketNo,
        assignedToUserId: assignee.id,
        actorUserId: actor.id,
      });

      return { ...updated, events: repository.listEvents(complaintId) };
    },

    addNote(complaintId: number, message: string, actor: PublicUser): StaffComplaintDetail {
      const existing = repository.findRawById(complaintId);
      if (!existing) {
        throw new NotFoundError('Complaint not found');
      }

      const nowIso = new Date().toISOString();
      repository.addEvent({
        complaintId,
        eventType: 'NOTE_ADDED',
        actorUserId: actor.id,
        message,
        createdAt: nowIso,
      });

      const record = repository.findRawById(complaintId)!;
      const includeContact = actor.role === 'admin' || actor.role === 'operator';
      return {
        id: record.id,
        ticketNo: record.ticket_no,
        category: record.category,
        severity: record.severity,
        status: record.status,
        location: record.location,
        zone: record.zone,
        summary: record.summary,
        binId: record.bin_id,
        binCode: record.bin_code,
        reportedByUserId: record.reported_by_user_id,
        reportedByName: record.reported_by_name,
        reportedVia: record.reported_via,
        reporterContact: includeContact ? record.reporter_contact : null,
        assignedToUserId: record.assigned_to_user_id,
        assignedToName: record.assigned_to_name,
        resolutionNote: record.resolution_note,
        triagedAt: record.triaged_at,
        dispatchedAt: record.dispatched_at,
        resolvedAt: record.resolved_at,
        createdAt: record.created_at,
        updatedAt: record.updated_at,
        events: repository.listEvents(complaintId),
      };
    },

    deleteComplaint(complaintId: number, actor: PublicUser): void {
      const existing = repository.findRawById(complaintId);
      if (!existing) {
        throw new NotFoundError('Complaint not found');
      }
      repository.deleteComplaint(complaintId);
      logger.info('Complaint deleted', {
        ticketNo: existing.ticket_no,
        actorUserId: actor.id,
      });
    },
  };
}

export type ComplaintsService = ReturnType<typeof createComplaintsService>;
