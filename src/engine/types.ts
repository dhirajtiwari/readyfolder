// Core types for the readyfolder deterministic engine. Pure data, no DOM.

export type FieldType = 'text' | 'date' | 'boolean' | 'number' | 'money' | 'select' | 'textarea';
export type ItemKind = 'document' | 'record' | 'confirmation' | 'date' | 'note';
export type Importance = 'core' | 'recommended' | 'optional';
export type ItemStatus = 'missing' | 'valid' | 'expiring_soon' | 'expired' | 'not_applicable';

export interface FieldDef {
  id: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[];
  maxLength?: number;
  placeholder?: string;
  default?: string | boolean | number | null;
  sensitive?: boolean;
}

export interface ItemDef {
  id: string;
  label: string;
  helpText?: string;
  kind: ItemKind;
  importance: Importance;
  appliesWhen?: { field: string; equals: string | boolean | number };
  fields: FieldDef[];
  attachment?: { allowed?: boolean; maxFiles?: number; acceptedTypes?: string[] };
  expiry?: { tracksExpiry?: boolean; defaultIntervalMonths?: number | null; intervalIsUserEditable?: true };
  userEditable?: boolean;
}

export interface SectionDef {
  id: string;
  title: string;
  description?: string;
  items: ItemDef[];
}

export interface RulePack {
  schemaVersion: string;
  pack: {
    id: string;
    title: string;
    version: string;
    language: 'en-GB' | 'en';
    description?: string;
    origin: 'original-synthetic' | 'user-authored';
    contentStatement: string;
    subjectLabel?: string;
    lastEditedByUser?: string | null;
  };
  userEditableDefaults?: {
    reminderLeadDays?: number | null;
    targetDate?: string | null;
    targetDateLabel?: string | null;
    notes?: string | null;
  };
  sections: SectionDef[];
}

export type FieldValue = string | number | boolean | null;

/** Metadata for a file the user attached locally. The bytes never leave the browser. */
export interface AttachmentMeta {
  id: string;
  name: string;
  type: string;
  size: number;
  synthetic?: boolean;
}

export interface ItemAnswer {
  values: Record<string, FieldValue>;
  /** User explicitly marked this item as not applicable. */
  notApplicable?: boolean;
  /** User-editable interval in months, used only when no explicit "next due" date is entered. */
  intervalMonths?: number | null;
  attachments?: AttachmentMeta[];
}

export interface Answers {
  /** Evaluation date (YYYY-MM-DD). Kept in the answers so results are reproducible. */
  asOfDate: string;
  /** Days before an expiry date at which an item becomes "expiring_soon". User-editable. */
  reminderLeadDays: number;
  items: Record<string, ItemAnswer>;
}

export interface ItemResult {
  itemId: string;
  sectionId: string;
  label: string;
  kind: ItemKind;
  importance: Importance;
  status: ItemStatus;
  reasons: string[];
  /** Resolved expiry / next-due date, if any. */
  expiryDate: string | null;
  expirySource: 'entered' | 'computed_from_interval' | null;
  daysUntilExpiry: number | null;
  attachmentCount: number;
  countsTowardScore: boolean;
}

export interface ReadinessReport {
  packId: string;
  packTitle: string;
  asOfDate: string;
  reminderLeadDays: number;
  /** 0-100, weighted by importance (core 3, recommended 2, optional 1). */
  score: number;
  counts: Record<ItemStatus, number>;
  items: ItemResult[];
  /** Core/recommended items that are missing or expired. */
  gaps: { itemId: string; label: string; status: ItemStatus; importance: Importance }[];
  expiringSoon: { itemId: string; label: string; expiryDate: string | null; daysUntilExpiry: number | null }[];
}
