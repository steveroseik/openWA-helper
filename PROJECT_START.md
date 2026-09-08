# OpenWA Group Manager

Minimal project brief for a personal MVP that can be built in a couple of hours.

## Goal

Build a very small Next.js app that does only this:

1. connect to one OpenWA instance
2. pick one ready WhatsApp session
3. paste phone numbers
4. clean and deduplicate them
5. create a WhatsApp group
6. optionally add more numbers to an existing group

Everything else is out for now.

## Keep It Simple

### Do this

- one user only
- no auth
- one OpenWA server from `.env`
- one default country, `EG`
- one simple UI
- server routes for OpenWA calls
- in-memory or page-level state only

### Do not do this

- no database
- no Prisma
- no Redis
- no queue
- no audit log
- no roles
- no retries system
- no background jobs
- no invite-link rotation
- no admin promotion flow in v1
- no pairing-code flow in v1 unless it is trivial

## MVP Features

### 1. Session picker

- fetch sessions from OpenWA
- show session name and status
- allow selecting a `ready` session only
- show a simple error if no session is ready

### 2. Smart number paste

- large textarea
- accept commas, newlines, tabs, semicolons, and spaces
- strip `+`, spaces, hyphens, and parentheses
- normalize numbers to digits
- deduplicate numbers
- show:
  - valid numbers
  - duplicates
  - invalid values

### 3. Create group

- input: group name
- input: pasted numbers
- button: create group
- send normalized numbers to OpenWA as `<digits>@c.us`
- show success or failure

### 4. Add members to existing group

- fetch groups for selected session
- choose a group
- paste more numbers
- exclude numbers already in the group if easy to detect
- add participants

## Simplified Stack

- Next.js
- TypeScript
- Tailwind if desired, but optional
- simple route handlers under `app/api`
- `libphonenumber-js` if installed quickly, otherwise a basic Egypt-first parser

## Suggested Pages

- `/`
  - session selector
  - create-group form
  - existing-group add-members form

One page is enough for v1.

## Suggested File Structure

```text
src/
  app/
    page.tsx
    api/
      sessions/route.ts
      groups/route.ts
      groups/[groupId]/participants/route.ts
  lib/
    openwa.ts
    phone-parser.ts
    types.ts
```

## Environment Variables

```env
OPENWA_BASE_URL=http://localhost:2785
OPENWA_API_KEY=your_key_here
DEFAULT_PHONE_COUNTRY=EG
```

## OpenWA Client

Keep one tiny server-only helper:

- base URL from env
- send `X-API-Key`
- use `/api/...`
- no complex abstraction yet

## Phone Parsing Rules

Use the simplest acceptable logic:

1. split on commas, newlines, semicolons, tabs, and repeated spaces
2. remove non-digit characters except leading `+`
3. if number starts with `00`, convert to international form
4. if number starts with `0`, treat it as local Egypt number
5. normalize to digits only
6. deduplicate after normalization
7. convert valid numbers to `<digits>@c.us`

If `libphonenumber-js` slows you down, hardcode the basic Egypt path first and improve later.

## API Endpoints

### `GET /api/sessions`

- return OpenWA sessions

### `POST /api/groups`

Body:

```json
{
  "sessionId": "abc",
  "name": "My Group",
  "participants": ["201001234567@c.us"]
}
```

### `POST /api/groups/:groupId/participants`

Body:

```json
{
  "sessionId": "abc",
  "participants": ["201001234567@c.us"]
}
```

## UI Flow

### Create group

1. load page
2. fetch sessions
3. select ready session
4. enter group name
5. paste numbers
6. preview cleaned numbers
7. click create
8. show result

### Add members

1. select session
2. load groups
3. select group
4. paste numbers
5. preview cleaned numbers
6. click add members
7. show result

## What To Ignore

Ignore these until the basic flow works:

- authentication
- database persistence
- operation history
- retries
- partial-result storage
- admin management
- group description editing
- QR linking UI
- pairing code
- fancy dashboards
- production deployment concerns

## Build Order

1. create Next.js app
2. add env config
3. build `lib/openwa.ts`
4. build `lib/phone-parser.ts`
5. add `GET /api/sessions`
6. add `POST /api/groups`
7. add `POST /api/groups/:groupId/participants`
8. build one-page UI
9. test with a real OpenWA session

## Success Definition

This MVP is done when:

- the page loads sessions from OpenWA
- you can paste messy numbers and get cleaned output
- you can create a group from the cleaned numbers
- you can add another batch to an existing group

## Nice To Have Later

- QR session linking
- better validation with `libphonenumber-js`
- save recent groups
- admin promotion
- group description support
- operation log
- authentication
