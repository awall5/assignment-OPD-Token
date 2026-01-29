# OPD Token Allocation Engine

A hospital OPD token management system with priority-based allocation.

## Quick Start

```bash
npm install
npm start       # Start server on port 3000
npm test        # Run tests
npm run simulate # Run day simulation
```

## Priority System

| Priority | Source | Description |
|----------|--------|-------------|
| 5 | EMERGENCY | Always gets slot, preempts others |
| 4 | PAID_PRIORITY | Premium fast-track |
| 3 | FOLLOW_UP | Returning patients |
| 2 | ONLINE_BOOKING | Pre-scheduled |
| 1 | WALK_IN | OPD desk arrivals |

## Key Features

- Priority-based token allocation
- Emergency preemption
- Automatic waitlist management
- Cancellation with auto-promotion
- No-show handling

## API Endpoints

### Doctors
- `POST /api/doctors` - Create doctor
- `GET /api/doctors` - List doctors
- `POST /api/doctors/:id/slots` - Generate slots

### Tokens
- `POST /api/tokens` - Allocate token
- `GET /api/tokens` - List tokens
- `POST /api/tokens/:id/cancel` - Cancel
- `POST /api/tokens/:id/no-show` - Mark no-show
- `POST /api/tokens/:id/check-in` - Check in
- `POST /api/tokens/:id/complete` - Complete

### Slots
- `GET /api/slots` - List slots
- `GET /api/slots/:id/queue` - View queue

## Allocation Algorithm

```
1. If slot has capacity → allocate directly
2. If EMERGENCY or high priority → preempt lowest priority
3. Else → add to waitlist (sorted by priority)
4. On cancellation/no-show → promote from waitlist
```

## Example

```bash
# Create doctor
curl -X POST http://localhost:3000/api/doctors \
  -H "Content-Type: application/json" \
  -d '{"name":"Dr. Smith","specialization":"General"}'

# Generate slots
curl -X POST http://localhost:3000/api/doctors/{id}/slots \
  -H "Content-Type: application/json" \
  -d '{"date":"2026-01-30"}'

# Allocate token
curl -X POST http://localhost:3000/api/tokens \
  -H "Content-Type: application/json" \
  -d '{"patientId":"p1","patientName":"John","doctorId":"...","slotId":"...","source":"WALK_IN"}'
```
