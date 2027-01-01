export type UserRole = 'ceo' | 'manager' | 'staff';
export type AccountStatus = 'active' | 'inactive' | 'suspended' | 'dismissed';

export type EstatePhase = 'Phase 1' | 'Phase 2' | 'Phase 3' | 'Other' | 'Not Sure';
export type PropertyCategory = 'House' | 'Land' | 'Apartment' | 'Commercial' | 'Investment';
export type ListingType = 'Sale' | 'Rent' | 'Land' | 'Investment';
export type PropertyStatus =
  | 'Draft'
  | 'Published'
  | 'Reserved'
  | 'Sold'
  | 'Rented'
  | 'Unavailable'
  | 'Archived';

export type LeadStage =
  | 'New'
  | 'Contacted'
  | 'Inspection'
  | 'Negotiation'
  | 'Converted'
  | 'Lost';

export type LeadSource =
  | 'Website'
  | 'Facebook'
  | 'Instagram'
  | 'Google'
  | 'Referral'
  | 'WhatsApp'
  | 'Walk-in'
  | 'Other';

export type PaymentStatus = 'Pending' | 'Partially Paid' | 'Paid' | 'Overdue' | 'Cancelled';
export type PaymentVerification = 'unverified' | 'verified' | 'rejected';
export type InspectionStatus = 'Requested' | 'Scheduled' | 'Completed' | 'Rescheduled' | 'Cancelled';

export interface SafeUser {
  id: string;
  staffId?: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  department: string;
  jobPosition?: string;
  status: AccountStatus;
  employmentStatus?: 'Active' | 'On Leave' | 'Suspended' | 'Dismissed' | 'Inactive';
  dateJoined?: string;
  mustChangePassword: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface ProfileRecord extends SafeUser {
  passwordHash: string;
  passwordSalt: string;
  tokenVersion?: number;
  createdBy: string;
  updatedAt: string;
}

export interface PropertyVideoItem {
  id: string;
  source: 'upload' | 'url';
  provider: 'youtube' | 'vimeo' | 'direct' | 'supabase' | 'social';
  url: string;
  title?: string;
  platformName?: string;
  mimeType?: string;
  sizeBytes?: number;
  storage?: 'supabase';
  storagePath?: string;
  createdAt?: string;
}

export interface PropertyRecord {
  id: string;
  referenceCode: string;
  title: string;
  slug: string;
  category: PropertyCategory;
  propertyType: string;
  listingType: ListingType;
  phase: 'Phase 1' | 'Phase 2' | 'Phase 3';
  location: string;
  price: number;
  pricePeriod?: 'total' | 'per year';
  bedrooms: number | null;
  bathrooms: number | null;
  plotSizeSqm: number;
  summary: string;
  description: string;
  features: string[];
  images: string[];
  videos?: PropertyVideoItem[];
  paymentOptionIds: string[];
  availability: PropertyStatus;
  featured: boolean;
  isDemoRecord: boolean;
  titleDocumentNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerRecord {
  id: string;
  customerCode: string;
  fullName: string;
  phone: string;
  whatsapp?: string;
  email: string;
  address?: string;
  occupation?: string;
  customerType: 'Individual' | 'Company' | 'Investor';
  leadSource: LeadSource;
  interestedPropertyIds: string[];
  notes: string;
  createdById: string;
  assignedStaffId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InstalmentDetails {
  initialDeposit?: number;
  durationMonths?: number;
  frequency?: 'Monthly' | 'Quarterly' | 'Other';
  additionalInfo?: string;
}

export interface LeadRecord {
  id: string;
  enquiryRef: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  enquiryType: 'Purchase' | 'Land' | 'Rental' | 'Investment' | 'Consultation' | 'General';
  propertyCategory: string;
  propertyType: string;
  phase: EstatePhase;
  preferredLocation: string;
  propertyId: string | null;
  propertyRef: string;
  plotSize?: string;
  bedrooms?: number | null;
  minBudget?: number | null;
  maxBudget?: number | null;
  paymentPreference?: string;
  instalmentDetails?: InstalmentDetails;
  rentalMoveInDate?: string;
  rentalDuration?: string;
  occupants?: number | null;
  purpose: string;
  source: LeadSource;
  stage: LeadStage;
  notes: string;
  createdById: string;
  assignedStaffId: string | null;
  followUpDate?: string;
  consentRecordedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityRecord {
  id: string;
  leadId: string | null;
  customerId: string | null;
  staffId: string | null;
  staffName: string;
  type:
    | 'Lead Created'
    | 'Lead Assigned'
    | 'Lead Reassigned'
    | 'Customer Called — Manually Recorded'
    | 'Meeting Recorded'
    | 'Follow-up Created'
    | 'Follow-up Completed'
    | 'Inspection Scheduled'
    | 'Inspection Completed'
    | 'Lead Status Updated'
    | 'Payment Recorded'
    | 'Note Added';
  origin: 'system' | 'manual';
  summary: string;
  createdAt: string;
}

export interface TaskRecord {
  id: string;
  title: string;
  leadId: string | null;
  customerId: string | null;
  assignedStaffId: string | null;
  dueDate: string;
  dueTime?: string;
  priority: 'Low' | 'Normal' | 'High';
  status: 'Open' | 'Completed';
  notes: string;
  createdById: string;
  createdAt: string;
  completedAt?: string;
}

export interface InspectionRecord {
  id: string;
  leadId: string | null;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  propertyId: string | null;
  propertyTitle: string;
  phase: EstatePhase;
  preferredDate: string;
  preferredTime: string;
  status: InspectionStatus;
  assignedStaffId: string | null;
  outcomeNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface AssignmentRecord {
  id: string;
  leadId: string;
  fromStaffId: string | null;
  toStaffId: string | null;
  assignedById: string;
  reason: string;
  createdAt: string;
}

export interface PaymentPlanRecord {
  id: string;
  name: string;
  appliesTo: string;
  minInitialDepositPercent: number;
  durationMonths: number;
  frequency: 'Monthly' | 'Quarterly' | 'One-Time';
  approved: boolean;
  isDemoPlan: boolean;
  notes: string;
}

export interface SaleRecord {
  id: string;
  saleRef: string;
  customerId: string;
  customerName: string;
  propertyId: string;
  propertyTitle: string;
  propertyRef: string;
  phase: 'Phase 1' | 'Phase 2' | 'Phase 3';
  purchaseType: 'Outright' | 'Instalment' | 'Rental' | 'Investment';
  propertyPrice: number;
  initialDeposit: number;
  amountPaid: number;
  outstandingBalance: number;
  paymentPlanId: string | null;
  paymentPlanName: string;
  recordedById: string;
  status: 'Pending Approval' | 'Active' | 'Completed' | 'Cancelled';
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  paymentRef: string;
  saleId: string | null;
  customerId: string;
  customerName: string;
  propertyId: string | null;
  propertyTitle: string;
  propertyRef: string;
  phase: EstatePhase;
  purchaseType: string;
  propertyPrice: number;
  initialDeposit: number;
  outstandingBalance: number;
  paymentPlan: string;
  paymentFrequency: string;
  dueDate: string;
  amountPaid: number;
  status: PaymentStatus;
  verificationStatus: PaymentVerification;
  verifiedById?: string;
  verifiedAt?: string;
  recordedById: string;
  paymentDate: string;
  receiptRef: string;
  notes: string;
  createdAt: string;
}

export interface InvestmentPlanRecord {
  id: string;
  title: string;
  phase: 'Phase 1' | 'Phase 2' | 'Phase 3';
  propertyId: string | null;
  model: 'compound_annual' | 'fixed_return';
  minAmount: number;
  defaultDurationMonths: number;
  illustrativeRatePercent: number;
  summary: string;
  terms: string;
  approved: boolean;
  isIllustrativeDemo: boolean;
  createdAt: string;
}

export interface InvestmentEnquiryRecord {
  id: string;
  enquiryRef: string;
  leadId: string;
  fullName: string;
  phone: string;
  email: string;
  investmentId: string | null;
  investmentTitle: string;
  amount: number;
  durationMonths: number;
  paymentPreference: string;
  objective: string;
  notes: string;
  projectedValue: number;
  createdAt: string;
}

export interface ConsultationRecord {
  id: string;
  bookingRef: string;
  leadId: string;
  fullName: string;
  phone: string;
  email: string;
  consultationType:
    | 'Property Purchase'
    | 'Land Acquisition'
    | 'Investment'
    | 'Rental'
    | 'Property Information'
    | 'General Enquiry';
  preferredDate: string;
  preferredTime: string;
  preferredContactMethod: 'Phone' | 'WhatsApp' | 'Email' | 'In-Person';
  topic: string;
  message: string;
  feeMode: 'Free' | 'Paid';
  feeAmount: number;
  status: 'Pending Review' | 'Scheduled' | 'Completed' | 'Cancelled';
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  recipientRole: 'ceo' | 'staff';
  recipientUserId: string | null;
  title: string;
  message: string;
  category:
    | 'Enquiry'
    | 'Lead'
    | 'Assignment'
    | 'Inspection'
    | 'Task'
    | 'Payment'
    | 'System';
  readByUserIds: string[];
  createdAt: string;
}

export interface AuditEventRecord {
  id: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface EnquiryConsentRecord {
  id: string;
  enquiryRef: string;
  leadId: string;
  customerPhone: string;
  consentText: string;
  acceptedAt: string;
}

export interface SheetsSyncLogRecord {
  id: string;
  entityType: string;
  recordId: string;
  idempotencyKey: string;
  status: 'pending' | 'synced' | 'failed';
  errorMessage?: string;
  createdAt: string;
  syncedAt?: string;
}

export interface SheetsConfig {
  enabled: boolean;
  spreadsheetId: string;
  worksheetName: string;
  syncEntities: {
    customerEnquiries: boolean;
    propertyEnquiries: boolean;
    staffLeads: boolean;
    investmentEnquiries: boolean;
    consultations: boolean;
    inspections: boolean;
    approvedSales: boolean;
    approvedPayments: boolean;
  };
  includeInternalNotes: false;
  lastSyncedAt: string | null;
}

export interface EstateSettings {
  businessName: string;
  location: string;
  officeAddress: string;
  contactPhone: string;
  whatsappNumber: string;
  contactEmail: string;
  consultationMode: 'Free' | 'Paid';
  consultationFee: number;
  rentalDurations: string[];
  budgetRanges: { label: string; min: number; max: number }[];
  noticeBanner: string;
}

export interface PublicConfigResponse {
  settings: EstateSettings;
  paymentPlans: PaymentPlanRecord[];
  investments: InvestmentPlanRecord[];
  demoDataNotice: string;
}

export type ReportReviewStatus =
  | 'Pending CEO Review'
  | 'Confirmed by CEO'
  | 'Requires Revision'
  | 'Retained'
  | 'Deleted';

export interface ReportAttachmentMeta {
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storedFilename: string;
  storage?: 'supabase' | 'local';
  bucket?: string;
}

export interface FollowUpReportRecord {
  id: string;
  reportRef: string;
  leadId: string;
  leadRef: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  interestedProperty: string;
  staffUserId: string;
  staffName: string;
  staffCode: string;
  reportType: 'follow_up' | 'additional';
  // Section B — Contact Status
  contacted: 'Yes' | 'No';
  contactMethod: 'Phone Call' | 'WhatsApp' | 'Email' | 'Physical Meeting' | 'SMS' | 'Other';
  lastContactedDate: string;
  lastContactedTime: string;
  customerResponsiveness: 'Very Responsive' | 'Responsive' | 'Not Responsive' | 'Yet to Respond';
  genuineInterest: 'Yes' | 'No' | 'Undecided';
  // Section C — Customer Progress
  interestLevel: 'High Interest' | 'Moderate Interest' | 'Low Interest' | 'Not Interested';
  decisionStage:
    | 'Initial Enquiry'
    | 'Information Requested'
    | 'Considering Purchase'
    | 'Ready for Inspection'
    | 'Negotiation'
    | 'Payment Discussion'
    | 'Purchase Completed'
    | 'Not Proceeding';
  inspectionRequested: 'Yes' | 'No';
  expectedToVisit: 'Yes' | 'No' | 'Not Yet Confirmed';
  expectedVisitDate?: string;
  paymentTimeline:
    | 'Immediately'
    | 'Within 7 Days'
    | 'Within 30 Days'
    | 'Within 3 Months'
    | 'Later'
    | 'Not Specified';
  // Section D — Follow-up Report
  discussionSummary: string;
  customerResponse: string;
  nextAction:
    | 'Call Again'
    | 'Send Property Details'
    | 'Schedule Inspection'
    | 'Arrange Meeting'
    | 'Follow Up on Payment'
    | 'Await Customer Response'
    | 'Other';
  nextFollowUpDate?: string;
  nextFollowUpTime?: string;
  additionalRemarks?: string;
  attachment?: ReportAttachmentMeta | null;
  // Review lifecycle
  reviewStatus: ReportReviewStatus;
  reviewedById?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  reviewComment?: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  deletedById?: string | null;
  deletedByName?: string | null;
}

export interface ReportReviewRecord {
  id: string;
  reportId: string;
  reviewerUserId: string;
  reviewerName: string;
  reviewAction: 'confirm' | 'request_revision' | 'retain' | 'delete' | 'resubmit' | 'staff_delete';
  reviewComment: string;
  createdAt: string;
}

export interface StaffInvitationRecord {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  staffId: string;
  department: string;
  jobPosition: string;
  role: UserRole;
  status: 'pending' | 'accepted' | 'expired' | 'revoked';
  expiresAt: string;
  attempts: number;
  maxAttempts: number;
  usedAt?: string | null;
  invitedById: string;
  invitedByName: string;
  supabaseUserId?: string | null;
  lastSentAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppDatabase {
  profiles: ProfileRecord[];
  staffInvitations?: StaffInvitationRecord[];
  properties: PropertyRecord[];
  customers: CustomerRecord[];
  leads: LeadRecord[];
  followUpReports: FollowUpReportRecord[];
  reportReviews: ReportReviewRecord[];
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
  auditEvents: AuditEventRecord[];
  enquiryConsents: EnquiryConsentRecord[];
  sheetsConfig: SheetsConfig;
  sheetsSyncLogs: SheetsSyncLogRecord[];
  settings: EstateSettings;
}

export function formatNaira(amount: number): string {
  if (!Number.isFinite(amount)) return '₦0';
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatCompactNaira(amount: number): string {
  if (!Number.isFinite(amount)) return '₦0';
  if (amount >= 1_000_000_000) return `₦${(amount / 1_000_000_000).toFixed(2)}B`;
  if (amount >= 1_000_000) return `₦${(amount / 1_000_000).toFixed(1)}M`;
  return formatNaira(amount);
}
