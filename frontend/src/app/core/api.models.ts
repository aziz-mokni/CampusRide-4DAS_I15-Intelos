// Mirrors the backend DTOs as seen through the api-gateway (paths are not rewritten).
// Instants are ISO-8601 UTC strings; BigDecimal arrives as a number.

export const API = '/api/v1';

/** UUID or Mongo id. Ids read from the page address must pass this before going into an API path ("../" would pick another endpoint). */
export const isId = (s: string) => /^[\w-]+$/.test(s);

/** A resource's value, or undefined: Angular's value() throws once the request failed (render that via .error()). */
export const val = <T>(r: { hasValue(): boolean; value(): T }): T | undefined => (r.hasValue() ? r.value() : undefined);

// ---- users (USERS) ----
export type Role = 'USER' | 'ADMIN';
export type UserStatus = 'ACTIVE' | 'BLOCKED';

export interface Profile {
  firstName: string;
  lastName: string;
  phone: string | null;
  university: string | null;
  photoUrl: string | null;
  bio: string | null;
}

export interface UserResponse {
  id: string; // internal USERS id (not the Keycloak sub)
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  status: UserStatus;
  createdAt: string;
  driver: boolean;
  profile: Profile;
  keycloakId: string; // Keycloak sub (meeting-service participants)
}

/** Public minimal view of a user (driver search, conversation titles). */
export interface UserSummary {
  id: string;
  keycloakId: string;
  firstName: string;
  lastName: string;
}

export interface CreateUserRequest {
  email: string;
  password?: string; // ADMIN only: also creates the Keycloak account
  firstName: string;
  lastName: string;
  phone?: string;
  university?: string;
  photoUrl?: string;
  bio?: string;
}

export type UpdateProfileRequest = Omit<CreateUserRequest, 'email' | 'password'>;

export interface PagedUsers {
  content: UserResponse[];
  page: number;
  size: number;
  totalElements: number;
}

export interface VehicleRequest {
  brand: string;
  model: string;
  color?: string;
  plateNumber: string;
  seats: number; // >= 1
}
export interface VehicleResponse extends VehicleRequest {
  id: string;
}

// ---- trips (TRIPS) ----
export type TripStatus = 'PUBLISHED' | 'FULL' | 'CANCELLED' | 'COMPLETED';

export interface LocationRequest {
  campus: string;
  ville: string;
  adresse: string;
  /** WGS84, optional but always as a pair; only fills a place that has none yet. */
  latitude?: number | null;
  longitude?: number | null;
}
export interface LocationResponse extends LocationRequest {
  id: string;
}

export interface CreateTripRequest {
  departureId: string;
  arrivalId: string; // must differ from departureId
  date: string; // ISO instant, must be in the future
  places: number; // >= 1
  prix: number; // >= 0
}

export interface UpdateTripRequest {
  departureId?: string;
  arrivalId?: string;
  date?: string;
  places?: number; // >= 0
  prix?: number; // >= 0
  status?: 'CANCELLED' | 'COMPLETED';
}

export interface TripResponse {
  id: string;
  driverId: string; // internal USERS id
  date: string;
  places: number; // seats remaining
  prix: number;
  status: TripStatus;
  departure: LocationResponse;
  arrival: LocationResponse;
}

export interface TripSearch {
  from?: string;
  to?: string;
  date?: string; // YYYY-MM-DD
  maxPrice?: number;
  page?: number;
  size?: number;
}

// ---- bookings (BOOKINGS) ----
export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'CANCELLED' | 'COMPLETED';
export type PaymentMethod = 'CASH' | 'CARD';
export type PaymentStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUNDED';

export interface BookingRequest {
  tripId: string;
  passengerId: string; // internal USERS id of the current user
  seats: number; // >= 1
}
export interface Booking {
  id: string;
  tripId: string;
  passengerId: string;
  seats: number;
  totalPrice: number;
  status: BookingStatus;
  createdAt: string; // LocalDateTime, no zone
}
export interface Payment {
  id: string;
  bookingId: string;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  paidAt: string | null;
}

// ---- reputation (REPUTATION) ----
export type ReviewType = 'DRIVER_TO_PASSENGER' | 'PASSENGER_TO_DRIVER';
export type ReportReason = 'DANGEROUS_DRIVING' | 'NO_SHOW' | 'INAPPROPRIATE_BEHAVIOR' | 'FRAUD' | 'OTHER';
export type ReportStatus = 'PENDING' | 'UNDER_REVIEW' | 'ACCEPTED' | 'REJECTED';
export type SanctionType = 'WARNING' | 'SUSPENSION' | 'BAN';

export interface Page<T> {
  content: T[];
  page: { size: number; number: number; totalElements: number; totalPages: number };
}

export interface ReviewRequest {
  tripId: string;
  authorId: string;
  targetId: string;
  rating: number; // 1..5
  comment?: string; // max 1000
}
export interface Review {
  id: string;
  tripId: string;
  authorId: string;
  targetId: string;
  type: ReviewType;
  rating: number;
  comment: string | null;
  createdAt: string;
}
export interface Score {
  id: string;
  userId: string;
  averageRating: number;
  reviewCount: number;
  validatedReports: number;
  trustScore: number;
  updatedAt: string;
}
export interface ReportRequest {
  reporterId: string;
  reportedUserId: string;
  tripId?: string;
  reason: ReportReason;
  description?: string; // max 2000
}
export interface Report {
  id: string;
  reporterId: string;
  reportedUserId: string;
  tripId: string | null;
  reason: ReportReason;
  description: string | null;
  status: ReportStatus;
  moderatorId: string | null;
  createdAt: string;
  decidedAt: string | null;
}
export interface DecisionRequest {
  status: ReportStatus;
  moderatorId: string;
  sanction?: { type: SanctionType; reason?: string; endDate?: string };
}
export interface Sanction {
  id: string;
  reportId: string;
  userId: string;
  type: SanctionType;
  reason: string | null;
  startDate: string;
  endDate: string | null;
}
export interface CompletedTrip {
  id: string;
  tripId: string;
  driverId: string;
  passengerIds: string[];
  completedAt: string;
  reviewDeadline: string;
}

// ---- notifications (NOTIFICATIONS) ----
export type NotificationType =
  | 'USER_REGISTERED'
  | 'BOOKING_CONFIRMED'
  | 'BOOKING_REJECTED'
  | 'BOOKING_CANCELLED'
  | 'PAYMENT_COMPLETED'
  | 'PAYMENT_FAILED'
  | 'TRIP_CANCELLED'
  | 'TRIP_COMPLETED'
  | 'REVIEW_PUBLISHED'
  | 'SANCTION_APPLIED'
  | 'MESSAGE_RECEIVED';
export type NotificationStatus = 'PENDING' | 'SENT' | 'READ' | 'FAILED';

export interface NotificationResponse {
  id: string;
  userId: string;
  type: NotificationType;
  channel: 'EMAIL' | 'IN_APP';
  status: NotificationStatus; // unread IN_APP == SENT
  message: string;
  createdAt: string;
}

// ---- meeting (MEETING) — participants are Keycloak subs ----
export type MessageType = 'TEXT' | 'IMAGE' | 'LOCATION';

export interface ConversationResponse {
  id: string;
  tripId: string | null; // null for a direct conversation
  participantIds: string[];
  messageCount: number; // as seen by the current user
  lastMessage: string | null; // short preview
  lastMessageAt: string | null;
}
export interface MessageResponse {
  id: string;
  senderId: string;
  type: MessageType;
  text: string | null; // TEXT only; null once deleted
  attachmentId: string | null; // IMAGE
  latitude: number | null; // LOCATION
  longitude: number | null;
  sentAt: string;
  editedAt: string | null;
  deleted: boolean;
  readBy: string[];
}
export interface AttachmentResponse {
  id: string;
  contentType: string;
  size: number;
}
