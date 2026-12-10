export const ITEM_CATEGORIES = [
  "Electronics",
  "ID Cards & Wallets",
  "Keys & Access Badges",
  "Bags & Backpacks",
  "Books & Notebooks",
  "Clothing & Accessories",
  "Water Bottles & Gear",
  "Other",
] as const;

export const CAMPUS_ZONES = [
  "Main Library",
  "Student Union",
  "Science & Engineering Hall",
  "Dining Commons",
  "Recreation & Gym",
  "North Residence Quad",
  "South Residence Quad",
  "Lecture Center",
  "Campus Shuttle & Parking",
  "Other Campus Area",
] as const;

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export const MATCH_CONFIDENCE_THRESHOLD = 0.7;
export const VERIFICATION_CONFIDENCE_THRESHOLD = 0.75;
export const PICKUP_CODE_TTL_HOURS = 48;
export const EMBEDDING_DIMENSIONS = 1536;
