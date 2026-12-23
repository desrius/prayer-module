# IMANTAS Prayer — Implementation plan

## 1. Start with repository discovery

Before implementation, inspect the existing IMANTAS Bible module and reuse:
- Framework and routing.
- Authentication and user ID model.
- Database/ORM and migration conventions.
- Design system, typography, spacing and icon library.
- Existing responsive navigation and mobile patterns.
- Bible passage reference format and translation provider adapter.
- Existing offline/PWA strategy.

Do not create a second app, auth system or design system. Add Prayer as a first-class module in the existing application.

## 2. Recommended architecture

Keep prayer domain logic independent from the Bible content provider.

Suggested feature structure (adapt to repository conventions):

```text
src/
  features/
    prayer/
      components/
        PrayerCard
        PrayerQuickAdd
        PrayerDetail
        PrayerFilters
        DailyFocus
        PrayerSession
        PrayerCollection
        WeeklyRhythmEditor
      pages/
        PrayerHomePage
        PrayerListPage
        PrayerDetailPage
        PrayerSettingsPage
      domain/
        prayer-types
        daily-selection
        weekly-rhythm
        prayer-status
      services/
        prayer-service
        prayer-selection-service
      repositories/
        prayer-repository
      tests/
```

Keep selection logic in a pure domain module so it can be unit tested without React or the database.

## 3. Data model

Use the project's existing database conventions. Suggested entities:

### PrayerRequest

- `id`
- `userId`
- `title` (required)
- `description` (nullable)
- `subject` (nullable; e.g. person or situation name)
- `status`: `active | answered | paused | archived`
- `primaryContextId` (nullable)
- `isPinned` (boolean, default false)
- `createdAt`
- `updatedAt`
- `lastPrayedAt` (nullable)
- `answeredAt` (nullable)
- `archivedAt` (nullable)

Do not add a priority score in the first version. If users later request prioritization, use a small optional enum and avoid turning prayer into task management.

### PrayerContext

- `id`
- `userId`
- `name`
- `slug`
- `icon` (optional, from an approved icon set)
- `sortOrder`
- `isDefault`
- `createdAt`

Seed optional starter contexts: Family, Friends, Church, Work, Community, Health & wellbeing, World, Personal growth, Gratitude. Users can rename, reorder, add and delete contexts. Deleting a context must not delete its prayer requests; set the reference to null or offer reassignment.

### PrayerGroup

- `id`
- `userId`
- `name`
- `description` (nullable)
- `icon` (optional)
- `sortOrder`
- `createdAt`

A group is an organizational collection only. It is not a shared-access group.

### PrayerRequestGroup

- `prayerRequestId`
- `groupId`
- unique composite key

Allow a request to belong to multiple groups.

### PrayerLabel

- `id`
- `userId`
- `name`
- normalized `slug`
- optional `colorToken` (restricted to design-system tokens, not arbitrary hex)
- `createdAt`

### PrayerRequestLabel

- `prayerRequestId`
- `labelId`
- unique composite key

### PrayerUpdate

- `id`
- `prayerRequestId`
- `userId`
- `body`
- `createdAt`
- optional `kind`: `note | answered_update | status_update`

Updates are append-only in normal UI. If editing is supported, preserve `updatedAt` and audit ownership.

### PrayerEvent

An event/history record for prayer actions:
- `id`
- `prayerRequestId`
- `userId`
- `eventType`: `prayed | status_changed | pinned | unpinned`
- `occurredAt`
- optional `sessionId`

This gives a reliable prayer history and makes `lastPrayedAt` a derived/cacheable value. Do not create a prayer event just because an item appeared in a daily selection.

### PrayerPassageLink

- `id`
- `prayerRequestId`
- canonical Bible passage reference (`bookId`, `chapter`, `startVerse`, `endVerse`)
- optional `translationId` (normally omit; passage identity is translation-neutral)
- `createdAt`

Reuse the Bible module's canonical passage-reference type.

### PrayerSession

- `id`
- `userId`
- `startedAt`
- `endedAt`
- `source`: `daily | shuffle | collection | manual`
- optional `localDate`
- no content fields

### PrayerSessionItem

- `sessionId`
- `prayerRequestId`
- `position`
- `result`: `prayed | skipped | not_marked`
- optional `markedAt`

A session item is not proof of prayer until the user explicitly marks it `prayed`.

### WeeklyPrayerRhythm

- `id`
- `userId`
- `enabled`
- `timezone`
- `dailyTarget` (default 5)
- `createdAt`
- `updatedAt`

### WeeklyPrayerRhythmDay

- `id`
- `rhythmId`
- `weekday` (0–6, define and document whether Sunday or Monday is 0)
- `sortOrder`

### WeeklyPrayerRhythmDayCollection

- `id`
- `rhythmDayId`
- `collectionType`: `context | group | label`
- `collectionId`

Validate that referenced collection belongs to the same user. For a simpler MVP, weekly rhythm can be deferred and only daily focus implemented.

## 4. API/service operations

Adapt names to existing conventions:

- `listPrayerRequests(filters, pagination)`
- `getPrayerRequest(id)`
- `createPrayerRequest(input)`
- `updatePrayerRequest(id, input)`
- `setPrayerStatus(id, status)`
- `deletePrayerRequest(id)` — permanent deletion, separate from archive
- `listContexts()`, `createContext()`, `updateContext()`, `deleteContext()`
- `listGroups()`, `createGroup()`, `updateGroup()`, `deleteGroup()`
- `listLabels()`, `createLabel()`, `updateLabel()`, `deleteLabel()`
- `addPrayerUpdate(requestId, body)`
- `linkBiblePassage(requestId, passageRef)`
- `recordPrayed(requestId, sessionId?)`
- `createPrayerSession(source, selectedRequestIds)`
- `finishPrayerSession(sessionId, itemResults)`
- `getDailyFocus(localDate, timezone, targetSize)`
- `shuffleDailyFocus(localDate, excludedIds, targetSize)`
- `getPrayerHistory(requestId)`

All operations must derive `userId` from the authenticated server session. Never trust a client-supplied user ID.

## 5. Daily Focus selection algorithm

### Requirements

- Same local date + same data should produce the same initial selection.
- Refreshing the page must not reshuffle.
- Shuffle is an explicit action.
- Pinned items and scheduled weekly collections are preferred.
- Recently prayed items should generally be lower priority, not permanently excluded.
- Do not select paused, answered or archived items.
- Do not write prayer events on selection.

### Deterministic initial selection

1. Query active requests belonging to the authenticated user.
2. Include items pinned for today.
3. If weekly rhythm is enabled, rank items matching today's configured collections.
4. Rank remaining items by `lastPrayedAt` ascending, with never-prayed first.
5. Add a small recency bonus for recently created requests so new needs are not overlooked.
6. Diversify across primary contexts/groups where possible.
7. Select up to the configured target (default 5).
8. Persist the daily selection (or persist a selection seed and algorithm version) so the selection is stable for the day.

Do not use an unseeded random number generator for the default daily view.

### Shuffle

- Shuffle only active eligible requests.
- Exclude already selected IDs when user chooses “Replace this one”.
- Keep pinned items unless the user explicitly removes them from today's selection.
- Persist the new selection and increment its selection version.
- Never alter prayer request records, statuses or history.

### Timezone

- Use the user's configured timezone or the browser/account timezone.
- Store timestamps in UTC.
- Compute daily selection boundaries using the user's IANA timezone.
- Test daylight-saving transitions.
- If timezone is missing, use the app's established user timezone behavior; do not silently assume UTC.

## 6. UI/UX implementation details

### Prayer home

- Header: “Prayer” and one-line description.
- Primary CTA: `Add prayer`.
- Daily Focus section with up to 5 cards.
- Buttons: `Start prayer time`, `Shuffle`, `Edit today's selection`.
- Compact active/answered counts below, not oversized dashboard metrics.
- Search and filters in All prayers.
- Collections area for contexts and groups.

### Add/edit form

Required:
- Title.

Optional:
- Details.
- Person/subject.
- Context.
- Groups (multi-select).
- Labels (create-on-enter).
- Linked Scripture.

Use progressive disclosure:
- Show title and details first.
- Put organization and Scripture under “Add details”.
- Preserve draft input if the user opens a selector and returns.
- Validate length and sanitize content.
- Avoid an oversized form on mobile.

### Prayer card

- Title and two-line description.
- One primary context chip.
- At most two secondary chips.
- Last prayed text.
- Pray now action.
- Overflow menu for edit, pause, mark answered, archive.

### Prayer session mode

- Full-screen or focused panel.
- One request at a time.
- Large readable text.
- Optional Scripture link.
- Previous/Next.
- `Prayed for this` and `Skip`.
- Exit without losing marked results.
- At finish, summarize only explicitly marked items.

### Visual design

Use the existing IMANTAS design system. If it has no prayer-specific tokens, propose:
- Warm neutral surface, subtle separators and restrained accent.
- Clear typography hierarchy.
- Rounded but not excessively card-heavy layout.
- Context icons only where they improve scanning.
- Avoid a rainbow of label colors; use subtle tokens with sufficient contrast.
- Respect dark mode, keyboard navigation, focus states and reduced motion.

Do not use emoji as the only label identifier. Icons must have text labels or accessible names.

## 7. Privacy and security

Prayer notes can include sensitive details about the user and other people.

- Enforce `userId` ownership in every query and mutation.
- Apply database row-level security if supported by the existing platform.
- Do not include prayer content in logs, analytics, tracing spans, exception messages or URLs.
- Analytics may record generic events such as `prayer_session_started`, but never titles, labels, subject names or descriptions.
- Do not send prayer data to an LLM or external categorization API.
- Notifications must not expose request titles or names on lock screens.
- Use existing encryption-at-rest and TLS controls.
- Provide data export and permanent deletion.
- Avoid shared prayer groups in MVP. If introduced later, design explicit per-request consent and membership permissions separately from personal groups.

## 8. Offline and sync

If the Bible module supports PWA/offline:
- Cache the user's own prayer data locally using the app's existing secure storage approach.
- Queue create/update/prayed events for sync when offline.
- Use stable IDs and idempotency keys to prevent duplicate events.
- Define conflict behavior: append-only updates/events should merge; concurrent edits to the same title/description should use a visible last-updated/conflict strategy.
- Do not cache prayer data on shared/public devices without clear user control.

If offline support is not already present, defer it rather than introducing a separate sync framework in the first prayer release.

## 9. Implementation milestones

### P0 — Inspect and design
- Inspect existing app and Bible module.
- Confirm routing, database, auth and design conventions.
- Produce a brief UI wireframe and schema migration proposal.
- Confirm whether the initial release is single-user/private only.

Exit: implementation proposal fits the current app.

### P1 — Core prayer requests
- Database migrations.
- Private CRUD for prayer requests.
- Status lifecycle.
- Contexts, groups and labels.
- Search/filter.
- Responsive add/edit and detail UI.

Exit: user can add and organize requests and retrieve them reliably.

### P2 — Daily Focus and sessions
- Deterministic daily selection.
- Shuffle/replace-one.
- Prayer session view.
- Explicit prayed events and history.
- Today landing page.

Exit: daily prayer session works without accidental status changes or duplicate history.

### P3 — Bible integration and polish
- Passage links from Bible reader and prayer detail.
- Accessibility review.
- Empty states and onboarding.
- Privacy/logging audit.
- Tests for user isolation and selection logic.

Exit: prayer page feels integrated, safe and easy to use.

### P4 — Weekly rhythm and reminders
- Weekly rhythm editor.
- Daily collection preferences.
- Generic opt-in reminder.
- Quiet hours and notification preferences.
- Optional export.

Exit: weekly rhythm is customizable and does not create missed-day backlog.

## 10. Test plan

### Domain logic
- Only active requests enter Daily Focus.
- Same local date returns same selection until user shuffles.
- Shuffle does not mutate requests or create prayed events.
- Pinned items are included unless explicitly removed.
- Selection diversifies contexts where possible.
- Weekly rhythm boosts matching collections but does not exclude everything else.
- No backlog is created for missed days.

### User flows
- Create request with title only.
- Create request with context, multiple groups and labels.
- Edit details without losing linked Scripture.
- Add dated update.
- Mark prayed and verify event/history.
- Mark answered with optional note.
- Reopen answered request.
- Pause/archive and verify exclusion from Daily Focus.
- Search by title, subject, label and context.
- Delete context/group/label without deleting prayer requests.

### Security
- User A cannot read or mutate User B's prayer requests, labels, groups, sessions or updates.
- No prayer body/title appears in telemetry or logs.
- Client cannot spoof another user ID.
- Notifications contain no sensitive content.

### Accessibility and responsive UI
- Full keyboard operation.
- Screen-reader labels for controls.
- Touch targets suitable for mobile.
- High contrast in light/dark mode.
- Layout works with long titles and large text.
- Empty state explains how to add the first prayer.

## 11. Agent execution instructions

1. Inspect the existing IMANTAS project before changing files.
2. Reuse its authentication, database, routing and UI system.
3. Implement P1 and P2 before weekly rhythm or notifications.
4. Keep daily selection pure and unit-tested.
5. Treat shuffle as a selection operation, never as a data mutation.
6. Keep prayer content private and out of third-party AI services.
7. Do not add social/sharing features unless explicitly requested.
8. Present a short summary of migrations, screens, tests and remaining decisions after each milestone.
