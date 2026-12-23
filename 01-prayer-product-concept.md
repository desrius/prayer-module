# IMANTAS Prayer — Product concept

## 1. Product vision

Add a Prayer space to the IMANTAS Bible module: a calm, private place to collect prayer requests, remember people and situations, organize them in meaningful ways, and return to them regularly.

The feature should help answer three questions without creating administrative work:

1. **What can I pray about?** — a clear, useful list of current requests.
2. **Who or what am I praying for?** — people, groups, situations and topics.
3. **What should I pray about today?** — a small daily selection, a flexible weekly rhythm or a shuffle option.

The experience should feel like a personal prayer journal, not a task manager or social network.

## 2. Product principles

- **Quiet and focused:** generous whitespace, readable typography, restrained color, no busy dashboards.
- **Private by default:** prayer content is personal data. No sharing, public profiles or AI processing by default.
- **Low-friction capture:** adding a prayer should take seconds. Title or short text is enough; all metadata is optional.
- **Flexible organization:** labels, contexts and groups solve different problems and should not be collapsed into one overloaded tag field.
- **Prayer, not productivity:** no guilt-inducing streaks, overdue warnings, completion percentages or competitive scores.
- **Remember outcomes gently:** allow a request to be marked answered, updated, paused or archived without implying that every prayer has a simple outcome.
- **Works for both brief and deep prayer:** a quick “pray for this today” card and a longer journal entry should coexist.
- **Connect to Scripture optionally:** a prayer can link to a Bible passage, but the user should never have to add one.

## 3. Information model: distinguish four concepts

### Prayer request (the core item)

A durable item the user wants to bring to prayer over time.

Examples:
- “For patience and wisdom in a difficult conversation.”
- “For Anna's family.”
- “For the church's next steps.”
- “For peace and protection during the trip.”

Fields:
- Short title (required).
- Description / details (optional).
- Person or subject (optional).
- Status: `active`, `answered`, `paused`, `archived`.
- Importance: optional `normal` / `重点` equivalent; avoid priority-heavy UI.
- Created date and last prayed date.
- Optional next reminder / cadence.
- Optional context, group, labels and linked Scripture.
- Optional private updates / journal entries.

### Context

A broad area of life or situation. Examples:
- Family
- Friends
- Church
- Work
- Health and wellbeing
- Community
- World
- Personal growth
- Gratitude

Contexts should be a small curated set, editable by the user. An item can have one primary context and optional secondary contexts.

### Group

A collection of people or requests that the user often prays for together. Examples:
- Immediate family
- Extended family
- Small group
- Church leadership
- Friends
- Neighbours

A group is not a permission boundary and does not imply shared access. It is an organizational shortcut. A prayer request can belong to more than one group.

### Labels

Flexible user-created tags for cross-cutting themes or temporary campaigns:
- `healing`
- `guidance`
- `gratitude`
- `decision`
- `school`
- `mission`
- `this month`

Labels should be lightweight, searchable and reusable. Avoid forcing users to choose from a long taxonomy.

### Why these are separate

- **Context** answers: “Which area of life is this about?”
- **Group** answers: “Who do I want to pray for together?”
- **Label** answers: “What theme or quality describes this request?”

Do not create a separate “person” object in MVP unless it provides clear value. A simple subject/name field is sufficient and avoids building a contacts database for sensitive information.

## 4. Main page UX

### Page layout

The Prayer page should have three clear levels:

1. **Today** — the primary landing view.
2. **All prayers** — browse, search and organize requests.
3. **Collections** — contexts, groups and labels.

Suggested layout:

```text
Prayer
A quiet place to remember what matters.

[ + Add prayer ]

TODAY
A small selection for today
[ Daily focus card ]  [ Shuffle ]

[ Start prayer time ]  [ Adjust today's selection ]

YOUR PRAYERS
[ Active 18 ] [ Answered 6 ] [ Paused 2 ]

[ Search prayers... ] [ Filter ]

For people       For situations       Gratitude
[Prayer card]    [Prayer card]         [Prayer card]

COLLECTIONS
[ Family ] [ Church ] [ Friends ] [ Work ] [ + New group ]
```

Keep the Today view uncluttered. Avoid displaying every statistic and every category above the fold.

### Prayer card

Each card should show:
- Title.
- Short excerpt (one or two lines).
- Primary context as a subtle chip.
- Optional group/labels as secondary metadata.
- Last prayed indicator in human language, e.g. “Prayed recently” or “Not prayed yet”.
- Quick actions: Pray now, Edit, More.

Do not put a long row of colored chips on every card. Show at most one context and one or two labels, with the rest in the detail view.

### Add prayer flow

A fast add interaction:
1. Title / “What would you like to pray for?”.
2. Optional details.
3. Optional person/subject.
4. Optional context, group and labels.
5. Save.

Make the first step immediately usable. Do not require the user to fill every field. Use a compact modal or side panel on desktop and a full-screen sheet on mobile.

Suggested quick-add examples shown as placeholder prompts, not pre-filled text:
- “For someone I care about…”
- “For a decision or situation…”
- “Something I’m thankful for…”

### Prayer detail

The detail view should contain:
- Full request and metadata.
- A prominent **Pray now** action.
- Add an update / journal note.
- Linked Scripture, if any.
- History: created, updates, last prayed, answered date.
- Status controls: Active, Answered, Paused, Archive.

A prayer update is a dated note, not an edit that overwrites the original request. This lets the user remember how a situation developed.

## 5. Daily prayer: best approach

Use a **Daily Focus** rather than a rigid daily checklist.

Each day, present a manageable selection:
- 3–7 active requests, with a default of 5.
- A mix of groups/contexts when possible.
- A balance between recently added and less recently prayed-for requests.
- Any item explicitly pinned for today.
- Optionally one gratitude item.

The user can:
- Start with today's selection.
- Replace one card.
- Shuffle the selection.
- Add or remove a card.
- Mark a request as prayed for today.
- Finish without marking every item.

Do not automatically mark every selected item as prayed. The user must explicitly mark it, ideally from the prayer session or card.

### Selection logic

Default selection should be deterministic for a given local day so the page does not reshuffle on every refresh.

Selection priorities:
1. Pinned for today.
2. Explicitly scheduled for today by a weekly plan.
3. Active requests not prayed for recently.
4. Mix contexts/groups where possible.
5. Avoid selecting several nearly identical items from the same group unless the user wants that.

Shuffle is an explicit user action and should produce a new selection, not alter the stored prayer requests or review history.

Allow the user to set daily target size (e.g. 3, 5 or 7). The default should be 5 and configurable.

## 6. Weekly prayer rhythm

Offer an optional **Weekly Rhythm**. It is a gentle guide, not an obligation.

Example starter rhythm:
- Monday — Family and close relationships.
- Tuesday — Friends and neighbours.
- Wednesday — Church and community.
- Thursday — Work, calling and decisions.
- Friday — People in need, suffering and healing.
- Saturday — World, leaders and current events.
- Sunday — Gratitude, worship and the coming week.

Users can edit every day, choose a context/group/label, or leave days empty. A day can contain multiple collections.

When a weekly rhythm is enabled:
- Today can prioritize the day's collections.
- The daily selection still includes overdue/unprayed items from other areas when useful.
- Missed days do not roll into a backlog.
- The user can disable it and use shuffle or the general daily selection instead.

Do not hard-code the example rhythm as the only Christian pattern. It is a starter template users can customize.

## 7. Prayer session

A focused “Start prayer time” mode can improve usability:
- One prayer request at a time.
- Large, readable title and details.
- Optional linked Scripture.
- Previous / Next.
- “Prayed for this” action.
- “Skip for now” action.
- Exit at any time.

At the end, show a calm summary of the items the user explicitly marked as prayed. Do not show a score, streak or percentage.

A timer is optional and should be off by default. Never make the user feel that prayer duration is being measured.

## 8. Answered prayers and gratitude

When a request is marked answered:
- Ask optionally for a short note: “What would you like to remember?”
- Save an answered date and optional outcome note.
- Move it out of the active queue into Answered.
- Keep it searchable and visible in an “Answered prayers” collection.
- Allow reopening if the situation changes.

Do not require a claim that the outcome happened exactly as requested. Offer a neutral status such as “Update / no longer active” if “Answered” does not fit.

A separate gratitude entry type may be useful later, but MVP can use a `gratitude` context or label and a normal prayer request. Avoid multiplying item types too early.

## 9. Integration with Bible module

- Link a prayer request to one or more Bible passages.
- From the Bible reader, “Add to prayer” creates a link or opens the quick-add form with the passage preselected.
- From a prayer detail, open the linked passage in the user's preferred translation.
- Optionally suggest a passage based on a user-selected topic, but do not use AI to infer sensitive circumstances.
- Prayer content and memorization content remain separate; linking a verse should not automatically create a memory card.

## 10. Privacy and trust

Prayer notes may contain highly sensitive information about the user and third parties.

MVP requirements:
- Private to the signed-in user.
- No sharing or collaboration by default.
- No public links.
- No analytics events containing prayer titles, descriptions, names, labels or notes.
- No AI summarization, classification or external processing by default.
- Encrypt in transit and at rest using the platform's standard controls.
- Avoid putting prayer content in logs, error traces, URLs or push-notification text.
- Notifications, if added, should be generic: “Your daily prayer time is ready.”
- Provide export and permanent deletion.
- If future shared prayer groups are added, they require a separate explicit opt-in and clear per-item sharing controls.

## 11. MVP scope

### Must have
- Prayer landing page with Today and All prayers.
- Add, edit, archive, pause and mark answered.
- Contexts, groups and user-defined labels.
- Search and filters.
- Daily Focus with deterministic selection.
- Explicit shuffle and replace-one action.
- Start prayer session and mark individual requests as prayed.
- Prayer update/journal entries.
- Bible passage links.
- Private-by-default storage.

### Nice to have after MVP
- Weekly prayer rhythm.
- Custom daily target and pinned requests.
- Recurring reminders.
- Export to Markdown/PDF.
- Gratitude timeline.
- Audio note capture.
- Optional shared prayer groups with granular permissions.

### Not in scope
- Public prayer wall.
- Publicly visible prayer requests.
- Likes, comments or reactions.
- AI-generated prayers or interpretations.
- Social accountability and streak leaderboards.
- Automatic notifications to contacts.

## 12. Success criteria

- Add a simple prayer request in under 15 seconds.
- Start a daily prayer session in one tap.
- User can find a request by title, context, group or label.
- Shuffle changes only the daily selection, never the source data.
- Marking an item prayed updates its history without closing the request.
- Answered requests remain available as a private record.
- No prayer content appears in analytics, URLs or logs.
- The page remains useful with only 3 requests and with hundreds of requests.
