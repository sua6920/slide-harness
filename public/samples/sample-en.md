# StudyMate: Implementation Summary

StudyMate is a study planner for university students. It pulls assignment deadlines from the campus LMS, turns them into a weekly plan, and nudges students before work piles up. This document summarizes what was built in the first six weeks.

## Problem & Goals

- Students juggle 5–7 courses, deadlines scattered across LMS / email / syllabus PDFs
- Pilot survey (n=84): 61% missed ≥1 deadline last semester
- Goal: single source of truth for deadlines + realistic weekly plan
- Non-goal: grading, LMS replacement

## Architecture

- Next.js 15 (App Router) + TypeScript
- Postgres (Supabase) for users/courses/tasks
- LMS sync worker → cron every 15 min → upsert tasks
- SSR/ISR for course pages, client components for planner drag & drop
- Edge middleware: auth check, locale redirect

```ts
export async function syncCourse(courseId: string) {
  const items = await lms.fetchAssignments(courseId);
  await db.task.upsertMany(items.map(toTask));
}
```

## Auth flow

Auth: OAuth w/ campus SSO → JWT (15 min) + refresh token rotation → httpOnly cookie. CSRF via SameSite=Lax + double-submit token. RLS on all tables.

## Planning algorithm

1. Collect open tasks w/ due date + estimate (default 2h if missing)
2. Score = urgency × weight; urgency = 1 / days_left
3. Greedy fill into free slots from calendar (Google Cal API), max 3h/day/course
4. Re-plan on task complete / new task / missed block

Edge cases: overlapping exams → exam prep blocks pinned first; tasks w/o estimate flagged in UI.

## Performance

- p95 page load 2.8s → 1.6s after ISR + image optimization
- LMS sync: batching + ETag → API calls ↓ 73%
- Planner re-plan < 120ms for 200 tasks (bench, M1)

## Testing

- Vitest unit tests: 142, coverage 81%
- Playwright E2E: login, sync, plan, drag & drop
- Load test k6: 500 VU, error rate 0.2%

## Known issues & next steps

- Google Cal sync occasionally dup events (idempotency key TODO)
- No offline mode yet → PWA + IndexedDB cache planned
- A11y: planner DnD not keyboard-accessible → add keyboard reorder
- Next: Notion import, push notifications, instructor dashboard (read-only)
