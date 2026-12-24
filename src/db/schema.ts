import {
  pgTable, pgEnum, uuid, text, boolean, integer, serial,
  timestamp, date, primaryKey, doublePrecision, uniqueIndex, jsonb, index, numeric,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { AdapterAccountType } from 'next-auth/adapters';

export const categoryEnum = pgEnum('category', [
  'health', 'family', 'financial', 'grief', 'gratitude',
  'guidance', 'relationships', 'work_career', 'spiritual_growth', 'other',
]);

export const prayerStatusEnum = pgEnum('prayer_status', ['active', 'answered', 'expired']);

export const notificationTypeEnum = pgEnum('notification_type', [
  'someone_prayed', 'message_received', 'prayer_answered', 'badge_earned',
  'partnership_request', 'partnership_ended', 'chain_joined', 'group_joined', 'testimony_posted',
]);

export const badgeTypeEnum = pgEnum('badge_type', [
  'first_light', 'first_prayer',
  'intercessor_bronze', 'intercessor_silver', 'intercessor_gold',
  'encourager_bronze', 'encourager_silver', 'encourager_gold',
  'faithful', 'devoted', 'witness', 'testimony', 'community_builder', 'donor',
]);

export const reportStatusEnum = pgEnum('report_status', ['pending', 'reviewed', 'dismissed']);

export const groupRoleEnum = pgEnum('group_role', ['owner', 'member']);

export const emailPreferenceEnum = pgEnum('email_preference', ['off', 'realtime', 'daily', 'weekly']);
export const activityLevelEnum = pgEnum('activity_level', ['new', 'active', 'power']);

// NextAuth required tables (users extended with app fields)
export const users = pgTable('users', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  name: text('name'),
  email: text('email').unique(),
  emailVerified: timestamp('email_verified', { mode: 'date' }),
  image: text('image'),
  currentStreak: integer('current_streak').default(0).notNull(),
  lastPrayedDate: date('last_prayed_date'),
  emailPreference: emailPreferenceEnum('email_preference').default('realtime').notNull(),
  notifyOnPrayed: boolean('notifyOnPrayed').default(true).notNull(),
  notifyOnMessage: boolean('notifyOnMessage').default(true).notNull(),
  notifyOnBadge: boolean('notifyOnBadge').default(true).notNull(),
  notifyOnDigest: boolean('notifyOnDigest').default(false).notNull(),
  quietHoursStart: integer('quietHoursStart'),
  quietHoursEnd: integer('quietHoursEnd'),
  quietHoursTimezone: text('quietHoursTimezone'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  onboardingCompleted: boolean('onboardingCompleted').default(false).notNull(),
  preferredCategories: text('preferredCategories').array().default([]).notNull(),
  activityLevel: activityLevelEnum('activityLevel').default('new').notNull(),
  // --- First-touch signup attribution (pj-s26-03, migration 0033) ---
  // Written once by events.createUser in src/lib/auth.ts from the pj_attr
  // cookie set in src/proxy.ts. Column names mirror churches.* so user-side and
  // church-side acquisition can be reported with the same vocabulary.
  //
  // This is the attribution system of record: Vercel Web Analytics on the
  // Hobby plan collects neither custom events nor UTM parameters, so the
  // channel question can only be answered here. See docs/analytics/events.md.
  //
  // signupReferrer is origin+path only (query string stripped) and
  // signupLandingPath is redacted — a signup that began on a prayer permalink
  // stores '/p/[id]', never a prayer ID.
  acquisitionSource: text('acquisition_source'),
  utmSource: text('utm_source'),
  utmMedium: text('utm_medium'),
  utmCampaign: text('utm_campaign'),
  signupReferrer: text('signup_referrer'),
  signupLandingPath: text('signup_landing_path'),
});

export const accounts = pgTable('accounts', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').$type<AdapterAccountType>().notNull(),
  provider: text('provider').notNull(),
  providerAccountId: text('provider_account_id').notNull(),
  refresh_token: text('refresh_token'),
  access_token: text('access_token'),
  expires_at: integer('expires_at'),
  token_type: text('token_type'),
  scope: text('scope'),
  id_token: text('id_token'),
  session_state: text('session_state'),
}, (t) => ({ pk: primaryKey({ columns: [t.provider, t.providerAccountId] }) }));

export const sessions = pgTable('sessions', {
  sessionToken: text('session_token').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expires: timestamp('expires', { mode: 'date' }).notNull(),
});

export const verificationTokens = pgTable('verification_tokens', {
  identifier: text('identifier').notNull(),
  token: text('token').notNull(),
  expires: timestamp('expires', { mode: 'date' }).notNull(),
}, (t) => ({ pk: primaryKey({ columns: [t.identifier, t.token] }) }));

// App tables
export const prayers = pgTable('prayers', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  authorId: uuid('author_id').references(() => users.id),
  /** What they asked to be called. Never show it when isAnonymous is true. */
  displayName: text('display_name'),
  content: text('content').notNull(),
  isAnonymous: boolean('is_anonymous').default(false).notNull(),
  isUrgent: boolean('is_urgent').default(false).notNull(),
  category: categoryEnum('category').notNull(),
  tags: text('tags').array().default([]).notNull(),
  suggestedVerse: text('suggested_verse'),
  status: prayerStatusEnum('status').default('active').notNull(),
  testimony: text('testimony'),
  imageUrl: text('image_url'),
  prayerCount: integer('prayer_count').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  answeredAt: timestamp('answered_at'),
  testimonyStory: text('testimonyStory'),
  followUpSentAt: timestamp('followUpSentAt'),
  groupId: uuid('group_id').references(() => groups.id, { onDelete: 'set null' }),
  churchId: uuid('church_id').references(() => churches.id, { onDelete: 'set null' }),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  country: text('country'),
  audioUrl: text('audio_url'),
  transcription: text('transcription'),
  videoUrl: text('video_url'),
  videoDurationSeconds: integer('video_duration_seconds'),
});

/** "How are you now?" Public wherever the prayer is. */
export const prayerUpdates = pgTable('prayer_updates', {
  id: uuid('id').primaryKey().defaultRandom(),
  prayerId: uuid('prayer_id').notNull().references(() => prayers.id, { onDelete: 'cascade' }),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [index('prayer_updates_prayer_idx').on(t.prayerId, t.createdAt)]);

export type PrayerUpdate = typeof prayerUpdates.$inferSelect;

export const prayerInteractions = pgTable('prayer_interactions', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  prayerId: uuid('prayer_id').notNull().references(() => prayers.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id),
  message: text('message'),
  isAnonymous: boolean('is_anonymous').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  country: text('country'),
});

export const notifications = pgTable('notifications', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: notificationTypeEnum('type').notNull(),
  relatedPrayerId: uuid('related_prayer_id').references(() => prayers.id),
  relatedInteractionId: uuid('related_interaction_id').references(() => prayerInteractions.id),
  read: boolean('read').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const badges = pgTable('badges', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: badgeTypeEnum('type').notNull(),
  awardedAt: timestamp('awarded_at').defaultNow().notNull(),
});

export const reports = pgTable('reports', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  reporterId: uuid('reporter_id').references(() => users.id),
  prayerId: uuid('prayer_id').references(() => prayers.id),
  interactionId: uuid('interaction_id').references(() => prayerInteractions.id),
  reason: text('reason').notNull(),
  status: reportStatusEnum('status').default('pending').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rateLimits = pgTable('rate_limits', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  key: text('key').notNull(),
  count: integer('count').default(1).notNull(),
  windowStart: timestamp('window_start').defaultNow().notNull(),
});

export const salvationDecisions = pgTable('salvation_decisions', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: uuid('user_id').references(() => users.id),
  name: text('name'),
  country: text('country'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// --- Church Finder ---

export const savedChurches = pgTable(
  "saved_churches",
  {
    id: uuid("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    googlePlaceId: text("google_place_id").notNull(),
    name: text("name").notNull(),
    address: text("address").notNull(),
    savedAt: timestamp("saved_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("saved_churches_user_place_idx").on(t.userId, t.googlePlaceId)]
);

export const churchClaims = pgTable("church_claims", {
  id: uuid("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  googlePlaceId: text("google_place_id").notNull().unique(),
  claimedByUserId: uuid("claimed_by_user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  churchEmail: text("church_email").notNull(),
  denomination: text("denomination"),
  worshipStyle: text("worship_style"),
  serviceTimes: jsonb("service_times").$type<
    { day: string; time: string; label: string }[]
  >(),
  website: text("website"),
  description: text("description"),
  verified: boolean("verified").notNull().default(false),
  verifyToken: text("verify_token"),
  verifyTokenExpiresAt: timestamp("verify_token_expires_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const churchRecommendations = pgTable(
  "church_recommendations",
  {
    id: uuid("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    googlePlaceId: text("google_place_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    denomination: text("denomination"),
    worshipStyle: text("worship_style"),
    note: text("note").notNull(),
    newcomerFriendly: boolean("newcomer_friendly").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("church_recommendations_user_place_idx").on(t.userId, t.googlePlaceId)]
);

export const churchSearchCache = pgTable("church_search_cache", {
  id: uuid("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  radiusMiles: integer("radius_miles").notNull(),
  results: jsonb("results").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  expiresAt: timestamp("expires_at").notNull(),
});

export const welcomeDripStatus = pgTable('welcomeDripStatus', {
  userId: uuid('userId').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  email1SentAt: timestamp('email1SentAt'),
  email2SentAt: timestamp('email2SentAt'),
  email3SentAt: timestamp('email3SentAt'),
  createdAt: timestamp('createdAt').defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type Prayer = typeof prayers.$inferSelect;
export type PrayerInteraction = typeof prayerInteractions.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type Badge = typeof badges.$inferSelect;
export type Report = typeof reports.$inferSelect;
export type SalvationDecision = typeof salvationDecisions.$inferSelect;
export type SavedChurch = typeof savedChurches.$inferSelect;
export type ChurchClaim = typeof churchClaims.$inferSelect;
export type ChurchRecommendation = typeof churchRecommendations.$inferSelect;
export type ChurchSearchCache = typeof churchSearchCache.$inferSelect;
export type WelcomeDripStatus = typeof welcomeDripStatus.$inferSelect;

export const churchAdminDripStatus = pgTable('churchAdminDripStatus', {
  id: uuid('id').primaryKey().defaultRandom(),
  churchId: uuid('church_id').notNull().references(() => churches.id, { onDelete: 'cascade' }).unique(),
  adminUserId: uuid('admin_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  email1SentAt: timestamp('email1_sent_at', { withTimezone: true }),
  email2SentAt: timestamp('email2_sent_at', { withTimezone: true }),
  email3SentAt: timestamp('email3_sent_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type ChurchAdminDripStatus = typeof churchAdminDripStatus.$inferSelect;

export type CategoryValue = typeof categoryEnum.enumValues[number];
export type BadgeType = typeof badgeTypeEnum.enumValues[number];

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: serial('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export type PushSubscription = typeof pushSubscriptions.$inferSelect;

// --- Check-ins (pj-s1.3-27) ---

export const checkInMoodEnum = pgEnum('check_in_mood', ['struggling', 'okay', 'better', 'breakthrough']);

export const checkIns = pgTable('check_ins', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  prayerId: uuid('prayer_id').notNull().references(() => prayers.id, { onDelete: 'cascade' }),
  mood: checkInMoodEnum('mood').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type CheckIn = typeof checkIns.$inferSelect;

// --- Grief Dates (pj-s1.3-29) ---

export const griefDates = pgTable('grief_dates', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  prayerId: uuid('prayer_id').references(() => prayers.id, { onDelete: 'set null' }),
  label: text('label').notNull(),
  anniversaryDate: date('anniversary_date').notNull(),
  lastSentYear: integer('last_sent_year'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type GriefDate = typeof griefDates.$inferSelect;

// --- Prayer Partnerships (pj-s2.1-31) ---

export const partnershipStatusEnum = pgEnum('partnership_status', ['active', 'ended', 'expired']);

export const prayerPartnerships = pgTable('prayer_partnerships', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  partnerId: uuid('partner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  status: partnershipStatusEnum('status').notNull().default('active'),
  matchedAt: timestamp('matched_at', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  endedBy: uuid('ended_by').references(() => users.id, { onDelete: 'set null' }),
  extendRequestedBy: uuid('extend_requested_by').references(() => users.id, { onDelete: 'set null' }),
}, (t) => [
  index('prayer_partnerships_user_status_idx').on(t.userId, t.status),
  index('prayer_partnerships_partner_status_idx').on(t.partnerId, t.status),
]);

export type PrayerPartnership = typeof prayerPartnerships.$inferSelect;

// --- Partner Messages (pj-s2.1-32) ---

export const partnerMessages = pgTable('partner_messages', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  partnershipId: uuid('partnership_id').notNull().references(() => prayerPartnerships.id, { onDelete: 'cascade' }),
  senderId: uuid('sender_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  content: text('content').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('partner_messages_partnership_created_idx').on(t.partnershipId, t.createdAt),
]);

export type PartnerMessage = typeof partnerMessages.$inferSelect;

// --- Prayer Adoptions (pj-s2.2-34) ---

export const prayerAdoptions = pgTable('prayer_adoptions', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  prayerId: uuid('prayer_id').notNull().references(() => prayers.id, { onDelete: 'cascade' }),
  adoptedAt: timestamp('adopted_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  uniqueIndex('prayer_adoptions_user_prayer_idx').on(table.userId, table.prayerId),
  index('prayer_adoptions_prayer_idx').on(table.prayerId),
]);

export type PrayerAdoption = typeof prayerAdoptions.$inferSelect;

// --- Prayer Chains (pj-s2.2-35) ---

export const prayerChains = pgTable('prayer_chains', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  prayerId: uuid('prayer_id').notNull().references(() => prayers.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'cascade' }),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type PrayerChain = typeof prayerChains.$inferSelect;

export const chainParticipants = pgTable('chain_participants', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  chainId: uuid('chain_id').notNull().references(() => prayerChains.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  slotHour: integer('slot_hour').notNull(),
}, (table) => [
  uniqueIndex('chain_participants_chain_slot_idx').on(table.chainId, table.slotHour),
  index('chain_participants_chain_idx').on(table.chainId),
]);

export type ChainParticipant = typeof chainParticipants.$inferSelect;

// --- Groups (pj-s2.3-37) ---

export const groups = pgTable('groups', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  description: text('description'),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'cascade' }),
  inviteCode: text('invite_code').notNull().unique(),
  isPublic: boolean('is_public').default(false).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  churchId: uuid('church_id').references(() => churches.id, { onDelete: 'set null' }),
  // --- ChMS Integration (pj-s18-02) ---
  externalChmsId: text('external_chms_id'),
  chmsProvider: text('chms_provider'),
}, (t) => [
  uniqueIndex('groups_chms_idx')
    .on(t.churchId, t.chmsProvider, t.externalChmsId)
    .where(sql`external_chms_id IS NOT NULL`),
]);

export const groupMembers = pgTable('group_members', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  groupId: uuid('group_id').notNull().references(() => groups.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: groupRoleEnum('role').notNull().default('member'),
  joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  uniqueIndex('group_members_group_user_idx').on(table.groupId, table.userId),
  index('group_members_user_idx').on(table.userId),
]);

export type Group = typeof groups.$inferSelect;
export type GroupMember = typeof groupMembers.$inferSelect;

// --- Collections (pj-s2.4) ---

export const collections = pgTable("collections", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  slug: text("slug").notNull().unique(),
  coverEmoji: text("coverEmoji"),
  isPublished: boolean("isPublished").notNull().default(false),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export const collectionPrayers = pgTable("collectionPrayers", {
  collectionId: uuid("collectionId").notNull().references(() => collections.id, { onDelete: "cascade" }),
  prayerId: uuid("prayerId").notNull().references(() => prayers.id, { onDelete: "cascade" }),
  addedAt: timestamp("addedAt").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.collectionId, t.prayerId] })]);

export type Collection = typeof collections.$inferSelect;
export type CollectionPrayer = typeof collectionPrayers.$inferSelect;

// --- Campaigns (pj-s3.2-49) ---

export const campaigns = pgTable('campaigns', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  description: text('description'),
  coverEmoji: text('cover_emoji'),
  isActive: boolean('is_active').notNull().default(false),
  startDate: date('start_date'),
  endDate: date('end_date'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type Campaign = typeof campaigns.$inferSelect;

// --- Feedback (pj-s3.3-51) ---

export const feedbackTypeEnum = pgEnum('feedback_type', ['bug', 'feature', 'general', 'praise']);

export const feedback = pgTable('feedback', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  type: feedbackTypeEnum('type').notNull().default('general'),
  message: text('message').notNull(),
  page: text('page'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type Feedback = typeof feedback.$inferSelect;

// --- Feature Flags (pj-s3.3-53) ---

export const featureFlags = pgTable('feature_flags', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  key: text('key').notNull().unique(),
  description: text('description'),
  isEnabled: boolean('is_enabled').notNull().default(false),
  allowedUserIds: text('allowed_user_ids').array().default([]).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export type FeatureFlag = typeof featureFlags.$inferSelect;

// --- Stripe Customers (pj-s4.1-57) ---

export const stripeCustomers = pgTable('stripe_customers', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  stripeCustomerId: text('stripe_customer_id').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type StripeCustomer = typeof stripeCustomers.$inferSelect;

// --- Donations (pj-s4.1-57) ---

export const donationStatusEnum = pgEnum('donation_status', ['pending', 'succeeded', 'failed', 'refunded']);

export const donations = pgTable('donations', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  stripePaymentIntentId: text('stripe_payment_intent_id').notNull().unique(),
  amountCents: integer('amount_cents').notNull(),
  currency: text('currency').notNull().default('usd'),
  status: donationStatusEnum('status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type Donation = typeof donations.$inferSelect;

// --- Plans (pj-s4.2-61) ---

export const planTierEnum = pgEnum('plan_tier', ['free', 'starter', 'pro', 'enterprise']);

export const plans = pgTable('plans', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  tier: planTierEnum('tier').notNull().unique(),
  name: text('name').notNull(),
  monthlyPriceCents: integer('monthly_price_cents').notNull().default(0),
  yearlyPriceCents: integer('yearly_price_cents').notNull().default(0),
  stripePriceIdMonthly: text('stripe_price_id_monthly'),
  stripePriceIdYearly: text('stripe_price_id_yearly'),
  features: text('features').array().default([]).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type Plan = typeof plans.$inferSelect;

// --- Subscriptions (pj-s4.2-60) ---

export const subscriptionStatusEnum = pgEnum('subscription_status', [
  'active', 'canceled', 'past_due', 'trialing', 'incomplete', 'unpaid', 'paused',
]);

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  stripeSubscriptionId: text('stripe_subscription_id').notNull().unique(),
  stripePriceId: text('stripe_price_id').notNull(),
  tier: planTierEnum('tier').notNull(),
  status: subscriptionStatusEnum('status').notNull().default('active'),
  currentPeriodStart: timestamp('current_period_start', { withTimezone: true }).notNull(),
  currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }).notNull(),
  cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export type Subscription = typeof subscriptions.$inferSelect;

// --- Churches (pj-s5.1-64) ---

export const churchMemberRoleEnum = pgEnum('church_member_role', ['admin', 'pastor', 'member']);

export const churches = pgTable('churches', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  logoUrl: text('logo_url'),
  subdomain: text('subdomain').unique(),
  welcomeMessage: text('welcome_message'),
  primaryColor: text('primary_color').default('#d4a843').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'cascade' }),
  subscriptionId: uuid('subscription_id').references(() => subscriptions.id, { onDelete: 'set null' }),
  // --- Acquisition + MRR attribution (pj-s17-mrr-dashboard) ---
  // acquisitionSource is a coarse-grained bucket (e.g. 'organic', 'referral',
  // 'directory', 'paid_search'). UTMs are preserved verbatim for detail.
  acquisitionSource: text('acquisition_source'),
  utmSource: text('utm_source'),
  utmMedium: text('utm_medium'),
  utmCampaign: text('utm_campaign'),
  // First time this church had an active paid subscription. Written by the
  // Stripe webhook on subscription activation; never updated afterwards, so
  // it survives churn + re-activation.
  firstPaidAt: timestamp('first_paid_at', { withTimezone: true }),
  // Redundant with subscriptions.tier (joined via subscriptionId) but
  // materialized on churches so the MRR dashboard doesn't need a join on
  // every query and we can detect downgrades cheaply.
  currentPlan: planTierEnum('current_plan').default('free').notNull(),
  previousPlan: planTierEnum('previous_plan'),
  // --- ChMS Integration (pj-s18-02) ---
  // 'planning-center' | 'breeze' | null
  chmsProvider: text('chms_provider'),
  // AES-256-GCM encrypted JSON blob stored as text (not jsonb)
  chmsConfig: text('chms_config'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const churchMembers = pgTable('church_members', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  churchId: uuid('church_id').notNull().references(() => churches.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: churchMemberRoleEnum('role').notNull().default('member'),
  joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  // --- ChMS Integration (pj-s18-02) ---
  externalChmsId: text('external_chms_id'),
  chmsProvider: text('chms_provider'),
  chmsStatus: text('chms_status'),      // 'active' | 'inactive'
  chmsSyncedAt: timestamp('chms_synced_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('church_members_church_user_idx').on(t.churchId, t.userId),
  index('church_members_user_idx').on(t.userId),
  uniqueIndex('church_members_chms_idx')
    .on(t.churchId, t.chmsProvider, t.externalChmsId)
    .where(sql`external_chms_id IS NOT NULL`),
]);

export type Church = typeof churches.$inferSelect;
export type ChurchMember = typeof churchMembers.$inferSelect;

// --- Pastoral Tools (pj-s5.2) ---

export const prayerFlagReasonEnum = pgEnum('prayer_flag_reason', [
  'self_harm', 'crisis', 'abuse', 'inappropriate', 'spam', 'other',
]);

export const prayerFlagStatusEnum = pgEnum('prayer_flag_status', [
  'pending', 'reviewed', 'dismissed', 'escalated',
]);

export const prayerFlags = pgTable('prayer_flags', {
  id: uuid('id').primaryKey().defaultRandom(),
  prayerId: uuid('prayer_id').notNull().references(() => prayers.id, { onDelete: 'cascade' }),
  churchId: uuid('church_id').references(() => churches.id, { onDelete: 'cascade' }),
  reason: prayerFlagReasonEnum('reason').notNull(),
  aiConfidence: doublePrecision('ai_confidence'),
  notes: text('notes'),
  status: prayerFlagStatusEnum('status').notNull().default('pending'),
  reviewedBy: uuid('reviewed_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
});

export const pastoralNotes = pgTable('pastoral_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  churchId: uuid('church_id').notNull().references(() => churches.id, { onDelete: 'cascade' }),
  prayerId: uuid('prayer_id').references(() => prayers.id, { onDelete: 'set null' }),
  memberId: uuid('member_id').references(() => users.id, { onDelete: 'set null' }),
  authorId: uuid('author_id').notNull().references(() => users.id),
  content: text('content').notNull(),
  isPrivate: boolean('is_private').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const prayerAssignmentStatusEnum = pgEnum('prayer_assignment_status', [
  'assigned', 'accepted', 'praying', 'completed',
]);

export const prayerAssignments = pgTable('prayer_assignments', {
  id: uuid('id').primaryKey().defaultRandom(),
  churchId: uuid('church_id').notNull().references(() => churches.id, { onDelete: 'cascade' }),
  prayerId: uuid('prayer_id').notNull().references(() => prayers.id, { onDelete: 'cascade' }),
  assignedTo: uuid('assigned_to').notNull().references(() => users.id),
  assignedBy: uuid('assigned_by').notNull().references(() => users.id),
  status: prayerAssignmentStatusEnum('status').notNull().default('assigned'),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('prayer_assignment_unique').on(t.prayerId, t.assignedTo),
]);

export type PrayerFlag = typeof prayerFlags.$inferSelect;
export type PastoralNote = typeof pastoralNotes.$inferSelect;
export type PrayerAssignment = typeof prayerAssignments.$inferSelect;

// --- Testimony Approvals (pj-s5.3) ---

export const testimonyApprovalStatusEnum = pgEnum('testimony_approval_status', [
  'pending', 'approved', 'rejected',
]);

export const testimonyApprovals = pgTable('testimony_approvals', {
  id: uuid('id').primaryKey().defaultRandom(),
  churchId: uuid('church_id').notNull().references(() => churches.id, { onDelete: 'cascade' }),
  prayerId: uuid('prayer_id').notNull().references(() => prayers.id, { onDelete: 'cascade' }),
  submittedBy: uuid('submitted_by').notNull().references(() => users.id),
  reviewedBy: uuid('reviewed_by').references(() => users.id),
  status: testimonyApprovalStatusEnum('status').notNull().default('pending'),
  testimony: text('testimony').notNull(),
  reviewNotes: text('review_notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('testimony_approval_unique').on(t.churchId, t.prayerId, t.submittedBy),
]);

export type TestimonyApproval = typeof testimonyApprovals.$inferSelect;

// --- Event Licenses (pj-s4.2-62) ---

export const eventLicenses = pgTable('event_licenses', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  stripePaymentIntentId: text('stripe_payment_intent_id').notNull().unique(),
  eventName: text('event_name').notNull(),
  attendeeCapacity: integer('attendee_capacity').notNull().default(100),
  validFrom: timestamp('valid_from', { withTimezone: true }).notNull(),
  validUntil: timestamp('valid_until', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type EventLicense = typeof eventLicenses.$inferSelect;

// --- Live Events (pj-s5.4) ---

export const eventStatusEnum = pgEnum('event_status', [
  'draft', 'active', 'paused', 'ended',
]);

export const events = pgTable('events', {
  id: uuid('id').primaryKey().defaultRandom(),
  churchId: uuid('church_id').notNull().references(() => churches.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  eventLicenseId: uuid('event_license_id').references(() => eventLicenses.id),
  status: eventStatusEnum('status').notNull().default('draft'),
  displayMode: text('display_mode').notNull().default('stream'), // 'stream' | 'spotlight' | 'category'
  startsAt: timestamp('starts_at', { withTimezone: true }),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const eventPrayerStatusEnum = pgEnum('event_prayer_status', [
  'pending', 'approved', 'spotlighted', 'hidden',
]);

export const eventPrayers = pgTable('event_prayers', {
  id: uuid('id').primaryKey().defaultRandom(),
  eventId: uuid('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  churchId: uuid('church_id').notNull().references(() => churches.id, { onDelete: 'cascade' }),
  content: text('content').notNull(),
  submitterName: text('submitter_name'),   // optional display name (can be anonymous)
  isAnonymous: boolean('is_anonymous').notNull().default(false),
  category: categoryEnum('category').notNull().default('other'),
  status: eventPrayerStatusEnum('status').notNull().default('pending'),
  moderatedBy: uuid('moderated_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Event = typeof events.$inferSelect;
export type EventPrayer = typeof eventPrayers.$inferSelect;

// --- Integration API Keys (Feature 90) ---

export const apiKeys = pgTable('api_keys', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  keyHash: text('key_hash').notNull().unique(),
  keyPrefix: text('key_prefix').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  lastUsedAt: timestamp('last_used_at'),
  revokedAt: timestamp('revoked_at'),
});

export type ApiKey = typeof apiKeys.$inferSelect;

// --- Platform Admin Dashboard (pj-s13) ---

export const moderationContentTypeEnum = pgEnum('moderation_content_type', [
  'prayer', 'testimony', 'partner_message', 'group_post', 'group_meta',
  'interaction_message', 'church_note',
]);

export const moderationCategoryEnum = pgEnum('moderation_category', [
  'selfHarm', 'spam', 'harassment', 'hate', 'sexual', 'other',
]);

export const moderationLogs = pgTable('moderation_logs', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  contentType: moderationContentTypeEnum('content_type').notNull(),
  contentSnippet: text('content_snippet'),
  category: moderationCategoryEnum('category').notNull(),
  aiConfidence: numeric('ai_confidence'),
  sourceRoute: text('source_route').notNull(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  resolvedBy: text('resolved_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('moderation_logs_category_created_idx').on(t.category, t.createdAt),
  index('moderation_logs_resolved_at_null_idx').on(t.resolvedAt).where(sql`${t.resolvedAt} IS NULL`),
]);

export type ModerationLog = typeof moderationLogs.$inferSelect;
export type NewModerationLog = typeof moderationLogs.$inferInsert;

export const adminActionTypeEnum = pgEnum('admin_action_type', [
  'hide_prayer', 'unhide_prayer', 'delete_prayer', 'resolve_report', 'dismiss_report',
  'mark_feedback_read', 'acknowledge_moderation_log', 'purge_user',
]);

export const adminActions = pgTable('admin_actions', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  adminEmail: text('admin_email').notNull(),
  action: adminActionTypeEnum('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: uuid('target_id').notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('admin_actions_created_idx').on(t.createdAt),
]);

export type AdminAction = typeof adminActions.$inferSelect;
export type NewAdminAction = typeof adminActions.$inferInsert;

export const contactSubjectEnum = pgEnum('contact_subject', [
  'General', 'Church Partnership', 'Feedback', 'Bug Report', 'Other',
]);

export const contactSubmissions = pgTable('contact_submissions', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  email: text('email').notNull(),
  subject: contactSubjectEnum('subject').notNull(),
  message: text('message').notNull(),
  readAt: timestamp('read_at', { withTimezone: true }),
  readBy: text('read_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('contact_submissions_read_at_null_idx').on(t.readAt).where(sql`${t.readAt} IS NULL`),
  index('contact_submissions_created_idx').on(t.createdAt),
]);

export type ContactSubmission = typeof contactSubmissions.$inferSelect;
export type NewContactSubmission = typeof contactSubmissions.$inferInsert;

// --- Sprint 17: church legal acceptances + 501(c)(3) verifications ---

export const legalDocumentTypeEnum = pgEnum('legal_document_type', [
  'dpa',
  'subprocessor_list',
  'terms',
  'privacy',
]);

export const nonprofitStatusEnum = pgEnum('nonprofit_status', [
  'unverified',
  'pending',
  'verified',
  'rejected',
]);

/**
 * Records each click-through acceptance of a versioned legal document
 * (DPA, Sub-processor list, etc.) by a church, attributed to the accepting user.
 * One row per (church, document_type, document_version, user) acceptance event.
 */
export const churchLegalAcceptances = pgTable('church_legal_acceptances', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  churchId: uuid('church_id').notNull().references(() => churches.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'set null' }),
  documentType: legalDocumentTypeEnum('document_type').notNull(),
  documentVersion: text('document_version').notNull(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }).defaultNow().notNull(),
  ipAddress: text('ip_address'),
}, (t) => [
  index('church_legal_acceptances_church_idx').on(t.churchId),
  index('church_legal_acceptances_church_doc_idx').on(t.churchId, t.documentType),
]);

export type ChurchLegalAcceptance = typeof churchLegalAcceptances.$inferSelect;
export type NewChurchLegalAcceptance = typeof churchLegalAcceptances.$inferInsert;

/**
 * 501(c)(3) nonprofit verification records. One active row per church.
 * `determinationLetterUrl` points to a Vercel Blob with the IRS determination
 * letter PDF. Admin reviews at /admin/legal-verifications.
 */
export const nonprofitVerifications = pgTable('nonprofit_verifications', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  churchId: uuid('church_id').notNull().references(() => churches.id, { onDelete: 'cascade' }),
  submittedByUserId: uuid('submitted_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  ein: text('ein'),
  legalName: text('legal_name'),
  determinationLetterUrl: text('determination_letter_url').notNull(),
  status: nonprofitStatusEnum('status').notNull().default('pending'),
  submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  reviewedBy: text('reviewed_by'),
  reviewNotes: text('review_notes'),
}, (t) => [
  index('nonprofit_verifications_church_idx').on(t.churchId),
  index('nonprofit_verifications_status_idx').on(t.status),
]);

export type NonprofitVerification = typeof nonprofitVerifications.$inferSelect;
export type NewNonprofitVerification = typeof nonprofitVerifications.$inferInsert;

// --- Enterprise Demo Leads (pj-s17-enterprise-demo-ui) ---

export const churchEnterpriseMemberBucketEnum = pgEnum('church_enterprise_member_bucket', [
  '<50', '50–150', '150–500', '500–2,000', '2,000+',
]);

export const churchEnterpriseCampusCountEnum = pgEnum('church_enterprise_campus_count', [
  '1 (single site)', '2–4', '5–10', '11+',
]);

export const churchEnterpriseChmsEnum = pgEnum('church_enterprise_chms', [
  'Planning Center', 'Breeze', 'ChurchTrac', 'Elvanto', 'Other', 'None',
]);

export const churchEnterpriseUseCaseEnum = pgEnum('church_enterprise_use_case', [
  'Prayer ministry', 'Small groups', 'Pastoral care', 'All of the above',
]);

export const churchEnterpriseTimelineEnum = pgEnum('church_enterprise_timeline', [
  'Ready now', '1–3 months', '3–6 months', 'Just exploring',
]);

/**
 * Enterprise (Network) demo request leads.
 * Populated by the /for-churches/demo form action.
 * Referenced by the follow-up email sequence (Sales) and the internal admin notification.
 */
export const churchEnterpriseLeads = pgTable('church_enterprise_leads', {
  id: uuid('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  churchName: text('church_name').notNull(),
  denomination: text('denomination'),
  cityState: text('city_state').notNull(),
  website: text('website').notNull(),
  memberBucket: churchEnterpriseMemberBucketEnum('member_bucket').notNull(),
  campusCount: churchEnterpriseCampusCountEnum('campus_count').notNull(),
  chms: churchEnterpriseChmsEnum('chms').notNull(),
  useCase: churchEnterpriseUseCaseEnum('use_case').notNull(),
  timeline: churchEnterpriseTimelineEnum('timeline').notNull(),
  contactName: text('contact_name').notNull(),
  contactEmail: text('contact_email').notNull(),
  contactPhone: text('contact_phone'),
  // Set to true when a Calendly booking is confirmed (via webhook or redirect param)
  calendlyBooked: boolean('calendly_booked').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('enterprise_leads_created_idx').on(t.createdAt),
  index('enterprise_leads_email_idx').on(t.contactEmail),
]);

export type ChurchEnterpriseLead = typeof churchEnterpriseLeads.$inferSelect;
export type NewChurchEnterpriseLead = typeof churchEnterpriseLeads.$inferInsert;

// --- Audit Events (pj-s17-audit-log) ---

export const auditEvents = pgTable('audit_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  churchId: uuid('church_id').notNull().references(() => churches.id, { onDelete: 'cascade' }),
  actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  targetType: text('target_type'),
  targetId: uuid('target_id'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('audit_events_church_id_idx').on(t.churchId),
  index('audit_events_created_at_idx').on(t.createdAt),
]);

export type AuditEvent = typeof auditEvents.$inferSelect;
export type NewAuditEvent = typeof auditEvents.$inferInsert;

// --- ChMS Sync Jobs (pj-s18-02) ---

export const chmsSyncJobs = pgTable('chms_sync_jobs', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  churchId: uuid('church_id').notNull().references(() => churches.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),
  jobType: text('job_type').notNull(),    // 'full_sync' | 'delta_sync' | 'push_summary'
  status: text('status').notNull().default('pending'),
  payload: jsonb('payload'),
  attempt: integer('attempt').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(3),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().default(sql`now()`),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('chms_sync_jobs_pending_idx')
    .on(t.nextAttemptAt)
    .where(sql`status = 'pending'`),
  index('chms_sync_jobs_church_idx').on(t.churchId, t.createdAt),
]);

export type ChmsSyncJob = typeof chmsSyncJobs.$inferSelect;
export type NewChmsSyncJob = typeof chmsSyncJobs.$inferInsert;

// --- ChMS Groups (pj-s22-08) ---
// Separate from the app-native `groups` table — these rows mirror groups imported
// from a CHMS provider. The app-native groups table has unused externalChmsId /
// chmsProvider columns from Sprint 18 that were never written to; these tables are
// the designated home for CHMS-sourced group data.

export const chmsGroups = pgTable('chms_groups', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  churchId: uuid('church_id').notNull().references(() => churches.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),           // 'planning-center' | 'breeze'
  externalId: text('external_id').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  isActive: boolean('is_active').notNull().default(true),
  raw: jsonb('raw').$type<Record<string, unknown>>(),
  syncedAt: timestamp('synced_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('chms_groups_church_provider_ext_idx').on(t.churchId, t.provider, t.externalId),
  index('chms_groups_church_id_idx').on(t.churchId),
]);

export const chmsGroupMembers = pgTable('chms_group_members', {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  groupId: uuid('group_id').notNull().references(() => chmsGroups.id, { onDelete: 'cascade' }),
  churchMemberId: uuid('church_member_id').references(() => churchMembers.id, { onDelete: 'set null' }),
  externalMemberId: text('external_member_id').notNull(),  // CHMS-side person ID
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('chms_group_members_group_ext_idx').on(t.groupId, t.externalMemberId),
  index('chms_group_members_group_id_idx').on(t.groupId),
]);

export type ChmsGroup = typeof chmsGroups.$inferSelect;
export type NewChmsGroup = typeof chmsGroups.$inferInsert;
export type ChmsGroupMember = typeof chmsGroupMembers.$inferSelect;
export type NewChmsGroupMember = typeof chmsGroupMembers.$inferInsert;
