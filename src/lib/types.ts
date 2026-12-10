export type ItemType = "lost" | "found";
export type ItemStatus = "open" | "matched" | "closed";
export type EmbeddingStatus = "ready" | "unavailable" | "pending";
export type MatchStatus =
  | "pending_verification"
  | "approved"
  | "rejected"
  | "closed";

export type NotificationType =
  | "match_found"
  | "verification_approved"
  | "verification_rejected"
  | "pickup_confirmed";

export interface AiAttributes {
  mainColor: string;
  objectType: string;
  brand: string | null;
  material: string | null;
  shape: string | null;
  visibleMarkings: string[];
  visualSummary: string;
  otherCharacteristics: string[];
}

export interface PublicItem {
  id: string;
  user_id: string;
  type: ItemType;
  title: string;
  category: string;
  description: string;
  campus_zone: string;
  event_at: string;
  image_path: string | null;
  signed_image_url?: string | null;
  ai_attributes: AiAttributes | null;
  embedding_status: EmbeddingStatus;
  status: ItemStatus;
  created_at: string;
  updated_at: string;
}

export interface MatchParticipantItem {
  id: string;
  user_id: string;
  type: ItemType;
  title: string;
  category: string;
  description: string;
  campus_zone: string;
  event_at: string;
  image_path: string | null;
  signed_image_url?: string | null;
  ai_attributes: AiAttributes | null;
  status: ItemStatus;
}

export interface VerificationQuestion {
  id: string;
  question: string;
}

export interface SafeMatchView {
  id: string;
  lost_item_id: string;
  found_item_id: string;
  lost_user_id: string;
  found_user_id: string;
  similarity_score: number;
  match_explanation: string;
  status: MatchStatus;
  verification_attempts: number;
  max_verification_attempts: number;
  pickup_code_expires_at: string | null;
  pickup_attempts: number;
  max_pickup_attempts: number;
  pickup_confirmed_at: string | null;
  created_at: string;
  updated_at: string;
  role: "claimant" | "finder";
  lost_item: MatchParticipantItem | null;
  found_item: MatchParticipantItem | null;
}

export interface NotificationRecord {
  id: string;
  user_id: string;
  match_id: string | null;
  type: NotificationType;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}
