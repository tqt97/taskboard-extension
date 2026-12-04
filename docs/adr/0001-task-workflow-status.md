# ADR 0001: Ordered task workflow and active milestone timing

- Status: Accepted
- Date: 2026-12-04

## Context

The previous status set mixed delivery stages and review/fix states without a
canonical order. Cards, counters and reminders also compared tasks to
`deadline`, which made a task look late after it had already reached Devup or
Staging up.

## Decision

Use this canonical status order:

```text
todo → in_progress → review → dev_up → devup_review → fix_sr
→ staging_up → staging_review → fix_bug → release → done
```

`Fix SR` loops back to `Devup review`; `Fix bug` loops back to `Staging up
review`. The active timing target is:

1. Before `dev_up`, use `devup` when present; otherwise use `deadline`.
2. From `dev_up` through `fix_sr`, use `staging`.
3. From `staging_up` through `fix_bug`, use `release`.
4. `release` and `done` have no active overdue target.

This target drives task-card labels, popup/management due-soon and overdue
counters, and service-worker reminders.

## Compatibility

The old persisted/imported status `waiting_jp_confirm` maps to
`devup_review`. Existing task data is retained; normalization happens when it
is read or imported.

## Consequences

- All status surfaces share one workflow and one timing rule.
- A completed Devup date cannot make a later-stage task late.
- Missing active milestones do not fall back to an unrelated completed date.
- `release` remains distinct from `done`, so final delivery can be visible
  before the task is manually closed.

## Rejected alternatives

- Comparing every status to `deadline`: simple, but wrong after a milestone is
  completed.
- Keeping `waiting_jp_confirm` as canonical: it describes a legacy detail,
  not a distinct gate in the new workflow.
- Inferring status transitions from dates: dates measure lateness; they do not
  prove that deployment or review actually happened.
