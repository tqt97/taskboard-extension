# Glossary

## Task workflow

```text
Todo → In progress → Review → Dev up → Devup review → Fix SR
                                  ↓                  ↘
                              Staging up → Staging up review → Fix bug
                                                ↓                 ↘
                                             Release → Done
```

`Fix SR` returns the task to the Devup review gate. `Fix bug` returns the task
to the Staging up review gate. `Release` is the final delivery stage and
`Done` is the terminal completed state.

## Status

The current workflow stage of a task. A status is not itself a date; it
determines which next milestone is active for overdue, due-soon and reminder
behavior.

## Active milestone

| Status group                           | Active milestone                           |
| -------------------------------------- | ------------------------------------------ |
| Todo, In progress, Review              | Devup; Deadline only when Devup is not set |
| Dev up, Devup review, Fix SR           | Staging up                                 |
| Staging up, Staging up review, Fix bug | Release                                    |
| Release, Done                          | None; the stage is already complete        |

## Overdue

A task is overdue only when its active milestone date is in the past. A past
date for a milestone already completed by the current status is not overdue.

## Legacy status

`waiting_jp_confirm` is the persisted status used by older exports and local
data. It is normalized to `devup_review` when data is loaded or imported. New
data must use the canonical workflow statuses.
