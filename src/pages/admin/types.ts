import type {
  ActivityRecord,
  AssignmentRecord,
  AuditEventRecord,
  ConsultationRecord,
  CustomerRecord,
  EstateSettings,
  FollowUpReportRecord,
  InspectionRecord,
  InvestmentEnquiryRecord,
  InvestmentPlanRecord,
  LeadRecord,
  NotificationRecord,
  PaymentPlanRecord,
  PaymentRecord,
  PropertyRecord,
  ReportReviewRecord,
  SafeUser,
  SaleRecord,
  SheetsConfig,
  SheetsSyncLogRecord,
  StaffInvitationRecord,
  TaskRecord,
} from '../../shared/types.ts';

export interface WorkspacePayload {
  user: SafeUser;
  properties: PropertyRecord[];
  leads: LeadRecord[];
  followUpReports: FollowUpReportRecord[];
  reportReviews: ReportReviewRecord[];
  customers: CustomerRecord[];
  activities: ActivityRecord[];
  tasks: TaskRecord[];
  inspections: InspectionRecord[];
  assignments: AssignmentRecord[];
  paymentPlans: PaymentPlanRecord[];
  sales: SaleRecord[];
  payments: PaymentRecord[];
  investments: InvestmentPlanRecord[];
  investmentEnquiries: InvestmentEnquiryRecord[];
  consultations: ConsultationRecord[];
  notifications: NotificationRecord[];
  staff: SafeUser[];
  staffInvitations?: StaffInvitationRecord[];
  emailOtpReady?: boolean;
  auditEvents: AuditEventRecord[];
  settings: EstateSettings;
  sheetsConfig?: SheetsConfig;
  sheetsSyncLogs?: SheetsSyncLogRecord[];
  sheetsEnvConfigured?: boolean;
}
