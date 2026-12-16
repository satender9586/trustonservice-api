# TrustOnServices API

Node.js, Express, Mongoose, and MongoDB API for the home service management system. Product scope and future workflows follow `Home_Service_System_Design.pdf`; implementation status is tracked in [PROJECT_FLOW.md](PROJECT_FLOW.md).

## Run locally

```sh
npm install
npm run dev
```

The server defaults to port `3000`. Configure the MongoDB connection and token secrets in `.env` as expected by `src/config/DB.connection.js` and `src/utils/Tokens.js`.

All routes use the `/api/v1` prefix. Send JSON requests with `Content-Type: application/json`. Protected endpoints accept the `accessToken` HttpOnly cookie or `Authorization: Bearer <access-token>`. Successful responses use `{ "statusCode", "message", "data", "success" }`; errors use `{ "statusCode", "message", "success", "error" }`.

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

> **Current implementation gap:** `auth.contollers.js` imports `UserSchema`, but `user.model.js` exports the model as `User`. Auth model/controller integration needs correction. Registration also accepts `role` from the public request, and role-based authorization is not yet implemented. Do not treat authentication as production-ready until these are fixed.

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
| `PATCH` | `/api/v1/bookings/:id` | Edit schedule, address, amounts, notes, status, or employee assignment |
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

Update payload example:

```json
{
  "scheduleAt": "2026-12-21T14:00:00+05:30",
  "assignedTo": "<employeeUserObjectId>",
  "notes": "Technician should bring a ladder"
}
```

Allowed update fields: `scheduleAt`, `address`, `amount`, `paidamount`, `notes`, `status`, and `assignedTo`. An assigned user must have role `employee`; assignment automatically sets status to `assigned` unless a status is also supplied. Current allowed booking statuses are `pending`, `confirmed`, `assigned`, `accepted`, `inprogress`, `completed`, `cancelled`, and `closed`.

## Current scope and design gaps

Implemented API modules are auth (with the gap above), leads, and basic bookings. Customer, category, and service models support booking creation, but these modules do not yet have their own CRUD routes. The design document also calls for assignment history, employee acceptance/rejection, status transition rules, payments, complaints/warranty, soft deletion, activity logs, notifications, RBAC, and pagination. Those are planned and are not implied by the current booking endpoints.

Current booking assignment is a basic field update. It does not yet check employee availability or record an assignment history. Current DELETE endpoints permanently remove records, while the design requires soft delete. See [PROJECT_FLOW.md](PROJECT_FLOW.md) for the roadmap and workflow status.
