# TrustOnServices API

Node.js, Express, Mongoose, and MongoDB API for the home service management system. Product scope and future workflows follow `Home_Service_System_Design.pdf`; implementation status is tracked in [PROJECT_FLOW.md](PROJECT_FLOW.md).

## Run locally

```sh
npm install
npm run dev
```

The server defaults to port `3000`. Configure the MongoDB connection and token secrets in `.env` as expected by `src/config/DB.connection.js` and `src/utils/Tokens.js`.

Required startup settings are `MONGO_URI`, `JWT_SECRET`, and `JWT_REFRESH_SECRET`. In production, also set `ALLOWED_ORIGINS` to a comma-separated list of trusted frontend origins, `NODE_ENV=production`, and `PORT`. Set `TRUST_PROXY_HOPS` only when deployed behind a known reverse proxy. The server validates configuration and connects to MongoDB before it starts listening.

`GET /health` reports whether MongoDB is connected. Helmet applies standard HTTP security headers. Authentication requests are limited to 20 per IP per 15 minutes, and public lead submissions to 30 per IP per 15 minutes. The current limiter uses in-memory storage; multi-instance deployments should configure a shared store such as Redis.

All API routes use the `/api/v1` prefix. Send JSON requests with `Content-Type: application/json`. Protected endpoints accept the `accessToken` HttpOnly cookie or `Authorization: Bearer <access-token>`. Successful responses use `{ "statusCode", "message", "data", "success" }`; errors use `{ "statusCode", "message", "success", "error" }`.

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Liveness/readiness check; returns `503` while MongoDB is disconnected |

## Authentication routes

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/register` | Current code: public | Register a user |
| `POST` | `/api/v1/auth/login` | Public | Login and set access/refresh cookies |
| `POST` | `/api/v1/auth/logout` | Authenticated | Clear token cookies |
| `POST` | `/api/v1/auth/refresh-token` | Authenticated by current router | Rotate tokens using refresh cookie |

Register payload:

```json
{
  "firstname": "Riya",
  "lastname": "Sharma",
  "email": "riya@example.com",
  "phone": "9876543210",
  "password": "change-this-password",
  "role": "customer"
}
```

Login payload:

```json
{
  "email": "riya@example.com",
  "password": "change-this-password"
}
```

Authentication business logic lives in `src/services/auth.service.js`; the controller handles HTTP input, cookies, and shared response formatting. Public registration always creates a customer account regardless of a supplied `role`. Auth responses remove the password field. Refresh currently requires both the authenticated route middleware and a valid refresh cookie, as configured in `auth.routes.js`.

## Leads

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/leads/create-lead` | Public | Create a website enquiry |
| `GET` | `/api/v1/leads` | Authenticated | List leads, newest first |
| `PATCH` | `/api/v1/leads/:id` | Authenticated | Edit lead contact/service details |
| `PUT` | `/api/v1/leads/:id` | Authenticated | Same update behavior as PATCH |
| `PATCH` | `/api/v1/leads/:id/status` | Authenticated | Change status and append a required note to history |
| `DELETE` | `/api/v1/leads/:id` | Authenticated | Delete a lead (currently hard delete) |

Create lead payload:

```json
{
  "firstname": "Rahul",
  "lastname": "Sharma",
  "email": "rahul@example.com",
  "phone": "9876543210",
  "category": "<categoryObjectId>",
  "services": "<serviceObjectId>",
  "description": "AC is not cooling"
}
```

`firstname`, `email`, `phone`, `category`, and `services` are required. New leads start with status `new`.

Update lead payload (only supported details can be sent):

```json
{
  "phone": "9876501234",
  "description": "Customer prefers an afternoon visit"
}
```

Status and note payload:

```json
{
  "status": "confirmed",
  "note": "Customer approved the estimate and requested a booking."
}
```

Allowed lead statuses are `new`, `contacted`, `qualified`, `confirmed`, and `lost`. Status history entries store the status, note, acting user when available, and timestamp. A confirmed lead is ready to appear in the booking queue.

## Bookings

Every booking route requires authentication.

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/bookings/eligible-leads` | List confirmed leads without bookings |
| `POST` | `/api/v1/bookings/from-lead/:leadId` | Convert one confirmed lead to a booking |
| `POST` | `/api/v1/bookings` | Create a booking for a direct phone call |
| `GET` | `/api/v1/bookings` | List bookings; optional filters below |
| `GET` | `/api/v1/bookings/:id` | Booking detail with customer, service, category, employee, and lead |
| `POST` | `/api/v1/bookings/:id/assign` | Assign or reassign an employee; appends to assignment history |
| `POST` | `/api/v1/bookings/:id/items` | Admin/manager adds a customer-approved price item |
| `POST` | `/api/v1/bookings/:id/finalize-price` | Admin/manager locks the inspected final price |
| `PATCH` | `/api/v1/bookings/:id` | Edit schedule, address, or notes |
| `DELETE` | `/api/v1/bookings/:id` | Delete a booking (currently hard delete) |

### Convert a confirmed lead

`GET /api/v1/bookings/eligible-leads` supplies the queue. To create a booking:

```json
{
  "scheduleAt": "2026-12-20T10:30:00+05:30",
  "address": "Flat 12, Sector 21, Noida",
  "amount": 1500,
  "notes": "Call on arrival"
}
```

The lead must have status `confirmed`. Category and service are taken from the lead. The API reuses a customer by email or phone, or creates one, then links the booking to the lead and customer. A lead can only be converted once. `scheduleAt` and `address` are required; `amount` defaults to `0` and `notes` is optional.

### Create a direct-call booking

```json
{
  "customer": {
    "firstName": "Aman",
    "lastname": "Verma",
    "email": "aman@example.com",
    "phone": "9876543210"
  },
  "category": "<categoryObjectId>",
  "service": "<serviceObjectId>",
  "scheduleAt": "2026-12-20T10:30:00+05:30",
  "address": "22 Park Street, Noida",
  "amount": 1200,
  "notes": "Customer called directly"
}
```

Customer `firstName`, `email`, and `phone`, plus `category`, `service`, `scheduleAt`, and `address`, are required. The service must be active and belong to the selected active category. If omitted, `amount` uses the service starting price when available, otherwise `0`.

### List and update bookings

List filters: `status`, `customerId`, `from`, and `to`, for example:

```text
GET /api/v1/bookings?status=pending&from=2026-12-01&to=2026-12-31
```

Assignment payload:

```json
{
  "employeeId": "<employeeUserObjectId>",
  "note": "Assigning the technician who handled the previous visit"
}
```

Only an authenticated admin or manager can call this endpoint. It verifies that the selected user has role `employee`, sets `assignedTo`, changes the booking status to `assigned`, and appends an `assignments` history item with the acting user, action (`assigned` or `reassigned`), note, and timestamp. It rejects completed, closed, and cancelled bookings. Conditional updates prevent a concurrent assignment from silently replacing another one. The current user schema has no active/availability field, so assignment cannot yet enforce those design rules.

Booking edit payload example:

```json
{
  "scheduleAt": "2026-12-21T14:00:00+05:30",
  "notes": "Technician should bring a ladder"
}
```

Allowed edit fields: `scheduleAt`, `address`, and `notes`. Use the dedicated assignment endpoint to change the assigned employee; status transitions use the employee job routes below. `amount` is the current total and is changed only through booking pricing routes. Booking statuses include `pending`, `confirmed`, `assigned`, `accepted`, `on_the_way`, `inprogress`, `completed`, `cancelled`, and `closed`.

### Booking price and additional items

The amount supplied at booking creation is stored as `baseAmount`, and `amount` holds the current total. After inspection, the assigned employee or an admin/manager can add itemized labor, parts, or other charges before finalizing the price. Every added charge requires customer approval and a note recording how approval was received. The server calculates each line total (`quantity × unitPrice`) and adds it to the booking's `amount`; clients cannot submit a line total or overwrite the amount directly.

`POST /api/v1/bookings/:id/items` (admin/manager) or `POST /api/v1/employee/jobs/:id/items` (currently assigned employee):

```json
{
  "name": "Replacement capacitor",
  "description": "Additional part identified during inspection",
  "quantity": 1,
  "unitPrice": 850,
  "customerApproved": true,
  "approvalNote": "Customer approved the 850 INR part cost in person."
}
```

Items cannot be added after completion or price finalization. Quantity must be greater than zero and no more than 1000; unit price must be non-negative. Each item stores its creator, role, timestamp, approval, and approval note.

`POST /api/v1/bookings/:id/finalize-price` (admin/manager) or `POST /api/v1/employee/jobs/:id/finalize-price` (currently assigned employee) takes no payload. It locks the current total and records who finalized it and when. Employee completion is blocked until pricing is finalized.

## Employee job routes

All employee endpoints require an authenticated user with the `employee` role. Employees only see currently assigned jobs and their own rejected assignments.

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/employee/jobs` | List the employee's assigned jobs; optional `?status=` filter |
| `GET` | `/api/v1/employee/jobs/:id` | View a booking currently assigned to the employee |
| `POST` | `/api/v1/employee/jobs/:id/accept` | Accept an assigned booking; no body |
| `POST` | `/api/v1/employee/jobs/:id/reject` | Reject an assigned booking with a reason; returns it to `pending` |
| `POST` | `/api/v1/employee/jobs/:id/items` | Add a customer-approved price item after inspection |
| `POST` | `/api/v1/employee/jobs/:id/finalize-price` | Finalize and lock the inspected booking total |
| `PATCH` | `/api/v1/employee/jobs/:id/status` | Move the job through work stages |
| `POST` | `/api/v1/employee/jobs/:id/feedback` | Add a one-time customer rating and message after completion |

Reject payload:

```json
{
  "reason": "I am unavailable during the scheduled time."
}
```

The reason must contain 5–500 characters. The rejection and reason remain on the booking assignment history after the booking returns to the admin queue.

Status update payloads:

```json
{ "status": "on_the_way" }
```

```json
{ "status": "inprogress" }
```

```json
{
  "status": "completed",
  "completionNotes": "Replaced the capacitor and tested cooling for 15 minutes."
}
```

The server enforces `assigned → accepted → on_the_way → inprogress → completed`. Only the currently assigned employee can accept, reject, add price items, finalize pricing, or update that booking. Completion requires finalized pricing and a 5–2000 character work note. The completion timestamp is recorded, and `warrantyUntil` is calculated from the service's `warrantyDays` when configured.

Feedback payload (only after completion):

```json
{
  "rating": 5,
  "message": "Customer was available on time and provided clear access to the unit."
}
```

This is an employee-authored rating/message about the customer, not a customer review. Rating must be an integer from 1 to 5; the message must contain 2–1000 characters. The API stores it on the booking and the customer's `employeeFeedback` history, and only permits one feedback entry per booking.

## Code organization

- `src/controllers` handles HTTP concerns: request validation, authorization checks, status codes, and response formatting.
- `src/services` contains reusable business workflows and database operations. Keep domain rules out of route handlers and controllers.
- `src/utils` contains shared primitives. Use `ApiError` and `responseHandler.js` (`sendApiResponse`, `sendApiError`, and `handleApiError`) instead of defining controller-specific response or error wrappers.
- When an API route, payload, or workflow changes, update this README and `PROJECT_FLOW.md` in the same change.

## Current scope and design gaps

Implemented API modules are auth (with the gap above), leads, bookings with assignment history and itemized price finalization, and employee job acceptance/rejection/status/completion/feedback. Customer, category, and service models support booking creation and feedback history, but these modules do not yet have their own CRUD routes. The design document also calls for payment records, complaints/warranty workflows, soft deletion, activity logs, notifications, complete RBAC, and pagination. Those remain planned and are not implied by the current endpoints.

Booking assignment records the employee and reassignment history, and the employee routes restrict actions to the current assignee. Assignment does not yet check employee availability. Current DELETE endpoints permanently remove records, while the design requires soft delete. See [PROJECT_FLOW.md](PROJECT_FLOW.md) for the roadmap and workflow status.
