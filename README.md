# TrustOnServices API

Node.js, Express, Mongoose, and MongoDB API for the home service management system. Product scope and future workflows follow `Home_Service_System_Design.pdf`; implementation status is tracked in [PROJECT_FLOW.md](PROJECT_FLOW.md).

## Run locally

```sh
npm install
npm run dev
```

The server defaults to port `3000`. Configure the MongoDB connection and token secrets in `.env` as expected by `src/config/DB.connection.js` and `src/utils/Tokens.js`.

Required startup settings are `MONGO_URI`, `JWT_SECRET`, and `JWT_REFRESH_SECRET`. In production, also set `ALLOWED_ORIGINS` to a comma-separated list of trusted frontend origins, `NODE_ENV=production`, and `PORT`. Set `TRUST_PROXY_HOPS` only when deployed behind a known reverse proxy. The server validates configuration and connects to MongoDB before it starts listening.

`GET /health` reports whether MongoDB is connected. Helmet applies standard HTTP security headers. Authentication requests are limited to 20 per IP per 15 minutes, public lead submissions to 30, and public complaint submissions to 10. The current limiter uses in-memory storage; multi-instance deployments should configure a shared store such as Redis.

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
| `GET` | `/api/v1/leads` | Admin/manager | List leads with category, service, and linked booking |
| `PATCH` | `/api/v1/leads/:id` | Admin/manager | Edit unconverted lead contact/service details |
| `PUT` | `/api/v1/leads/:id` | Admin/manager | Same update behavior as PATCH |
| `PATCH` | `/api/v1/leads/:id/status` | Admin/manager | Change unconverted lead status and append a required note |
| `DELETE` | `/api/v1/leads/:id` | Admin/manager | Delete an unconverted lead; linked leads are retained |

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

`firstname`, `email`, `phone`, `category`, and `services` are required. Category and service must be active, and the service must belong to that category. New leads start with status `new`.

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

Allowed lead statuses are `new`, `contacted`, `qualified`, `confirmed`, and `lost`. Status history entries store the status, note, acting user, and timestamp. A confirmed lead is ready to appear in the booking queue. After conversion, retain the lead as confirmed; operational changes belong to the linked booking or customer. Linked leads cannot be edited or deleted.

## Bookings

Every booking route requires an authenticated admin or manager. Employees use the separate `/api/v1/employee/jobs` routes, which scope records and actions to their current assignment.

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/bookings/eligible-leads` | List confirmed leads without bookings |
| `POST` | `/api/v1/bookings/from-lead/:leadId` | Convert one confirmed lead to a booking |
| `POST` | `/api/v1/bookings` | Create a booking for a direct phone call |
| `POST` | `/api/v1/bookings/:id/confirm` | Confirm a pending booking before employee assignment |
| `GET` | `/api/v1/bookings` | List bookings; optional filters below |
| `GET` | `/api/v1/bookings/:id` | Booking detail with customer, service, category, employee, and lead |
| `POST` | `/api/v1/bookings/:id/assign` | Assign or reassign an employee; appends to assignment history |
| `POST` | `/api/v1/bookings/:id/items` | Admin/manager adds a customer-approved price item |
| `POST` | `/api/v1/bookings/:id/finalize-price` | Admin/manager locks the inspected final price |
| `PATCH` | `/api/v1/bookings/:id` | Edit schedule, address, or notes |
| `DELETE` | `/api/v1/bookings/:id` | Delete an unassigned pending/confirmed booking; operational history is retained |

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

The lead must have status `confirmed`. Category and service are taken from the lead. The API reuses a customer by email or phone, or creates one, then links the booking to the lead and customer. A lead can only be converted once. The booking starts as `pending`; an admin/manager confirms it before assigning an employee. `scheduleAt` and `address` are required; `amount` defaults to the selected service's starting price (or `0`), and `notes` is optional.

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

Direct-call bookings also start as `pending`. Confirm with `POST /api/v1/bookings/:id/confirm`; an optional note can be supplied:

```json
{ "note": "Customer confirmed the appointment for Saturday morning." }
```

Only pending bookings can be confirmed. Booking status history records creation, confirmation, assignment, employee response, and work progression.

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

Only an authenticated admin or manager can call this endpoint. It verifies that the selected user has role `employee`, requires a `confirmed` booking (or an already assigned/accepted booking for reassignment), sets `assignedTo`, changes the status to `assigned`, and records assignment and status history. If an employee rejects an assignment with a reason, the booking returns to `confirmed` for reassignment. Conditional updates prevent a concurrent assignment from silently replacing another one. Employee availability checks remain future work because the user schema has no availability field.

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

All employee endpoints require an authenticated user with the `employee` role. Employees only see bookings currently assigned to them. Admins can review rejected assignment history in the booking detail.

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/employee/jobs` | List the employee's assigned jobs; optional `?status=` filter |
| `GET` | `/api/v1/employee/jobs/:id` | View a booking currently assigned to the employee |
| `POST` | `/api/v1/employee/jobs/:id/accept` | Accept an assigned booking; no body |
| `POST` | `/api/v1/employee/jobs/:id/reject` | Reject an assigned booking with a reason; returns it to `confirmed` for reassignment |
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

The server enforces `confirmed → assigned → accepted → on_the_way → inprogress → completed`; rejection returns the booking to `confirmed`. Only the current assignee can accept, reject, add price items, finalize pricing, or update the booking. Completion requires finalized pricing and a 5–2000 character work note. The completion timestamp is recorded, and `warrantyUntil` is calculated from the service's `warrantyDays` when configured. Booking detail returns `statusHistory` to both admin/manager and current assignee.

Feedback payload (only after completion):

```json
{
  "rating": 5,
  "message": "Customer was available on time and provided clear access to the unit."
}
```

This is an employee-authored rating/message about the customer, not a customer review. Rating must be an integer from 1 to 5; the message must contain 2–1000 characters. The API stores it on the booking and the customer's `employeeFeedback` history, and only permits one feedback entry per booking.

## Complaint management

Customers can report a problem after a service is completed using the booking number and phone number already registered on that booking. The API checks both values and accepts complaints only for completed bookings. The original booking stays completed as the record of the first visit; the complaint is a linked follow-up case, so its assignment, investigation, resolution, closure, and reopening do not erase the original service history.

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/complaints/intake` | Public, rate limited | Customer reports an issue on a completed booking |
| `POST` | `/api/v1/complaints` | Admin/manager | Record a complaint received by staff |
| `GET` | `/api/v1/complaints` | Admin/manager | List/filter complaint cases |
| `GET` | `/api/v1/complaints/:id` | Admin/manager | View complaint, customer, booking, assignment, and history |
| `POST` | `/api/v1/complaints/:id/assign` | Admin/manager | Assign or reassign an employee |
| `PATCH` | `/api/v1/complaints/:id/status` | Admin/manager | Start, escalate, or resolve a complaint |
| `POST` | `/api/v1/complaints/:id/notes` | Admin/manager | Append an investigation note |
| `POST` | `/api/v1/complaints/:id/close` | Admin/manager | Close a resolved case |
| `POST` | `/api/v1/complaints/:id/reopen` | Admin/manager | Reopen a resolved or closed case with a reason |
| `GET` | `/api/v1/employee/complaints` | Employee | List only complaints assigned to the employee |
| `GET` | `/api/v1/employee/complaints/:id` | Employee | View an assigned complaint |
| `PATCH` | `/api/v1/employee/complaints/:id/status` | Employee | Start work or resolve an assigned complaint |
| `POST` | `/api/v1/employee/complaints/:id/notes` | Employee | Add a note to an assigned complaint |

Customer intake payload:

```json
{
  "bookingNumber": "BK-1765812600000-4832",
  "phone": "9876543210",
  "subject": "AC stopped cooling after the visit",
  "description": "The unit stopped cooling again the next morning after the service.",
  "type": "service_quality"
}
```

The phone is matched to the booking's customer record. Supported types are `service_quality`, `damage`, `technician_behavior`, `billing`, `warranty`, and `other`. Priority defaults to `normal`; staff can set it to `low`, `normal`, `high`, or `urgent` when recording a complaint manually. Customer intake returns the complaint detail and number.

Manual admin complaint payload replaces `bookingNumber` and `phone` with `bookingId` and may include `priority` and `source` (`admin` or `phone`). The referenced booking must already be completed. Complaint creation links the case to the booking and customer, so it appears in both records' complaint history.

Complaint statuses are `open`, `in_progress`, `escalated`, `resolved`, `closed`, and `reopened`. Admins assign an employee with `{ "employeeId": "<employeeUserObjectId>", "note": "Original technician assigned for follow-up" }`. Employees only see cases currently assigned to them. Employee resolution uses `{ "status": "resolved", "message": "Replaced the failed connector and tested the unit." }`; the resolution message is required. Admins close resolved complaints and can reopen resolved or closed cases with `{ "reason": "The customer reports the same issue has returned." }`. Every status change and note is kept in the complaint history.

## Code organization

- `src/controllers` handles HTTP concerns: request validation, authorization checks, status codes, and response formatting.
- `src/services` contains reusable business workflows and database operations. Keep domain rules out of route handlers and controllers.
- `src/utils` contains shared primitives. Use `ApiError` and `responseHandler.js` (`sendApiResponse`, `sendApiError`, and `handleApiError`) instead of defining controller-specific response or error wrappers.
- When an API route, payload, or workflow changes, update this README and `PROJECT_FLOW.md` in the same change.

## Current scope and design gaps

Implemented API modules are auth, leads, bookings with confirmation, assignment/status history and itemized price finalization, employee job acceptance/rejection/status/completion/feedback, and complaints linked to completed bookings. Customer, category, and service models support booking creation and history, but these modules do not yet have their own CRUD routes. Remaining design gaps include payment records, warranty claim automation, soft deletion, activity logs, notifications, complete RBAC for other modules, and pagination.

Booking assignment records the employee and reassignment history, and the employee routes restrict actions to the current assignee. Assignment does not yet check employee availability. Allowed deletes permanently remove records, while the design requires soft delete. Booking deletion is limited to unassigned pending/confirmed records, and linked leads cannot be deleted. See [PROJECT_FLOW.md](PROJECT_FLOW.md) for the roadmap and workflow status.
