# TrustOnServices API

Node.js, Express, Mongoose, and MongoDB API for the home service management system. Product scope and future workflows follow `Home_Service_System_Design.pdf`; implementation status is tracked in [PROJECT_FLOW.md](PROJECT_FLOW.md).

## Run locally

```sh
npm installe
cp .env.example .env
# Set separate secrets generated with: openssl rand -base64 48
npm run dev
```

`src/config/env.js` validates all runtime settings. `MONGO_URI`, `JWT_SECRET`, and `JWT_REFRESH_SECRET` are required; secrets must differ and be at least 32 characters. It also validates the port, MongoDB URL, exact CORS origins, proxy hop count, business timezone, and upload size. Production requires `ALLOWED_ORIGINS`. `UPLOAD_DIR` defaults to `./uploads`; mount persistent service storage in production. `.env` is local-only and ignored by Git; `.env.example` contains placeholders. The server validates configuration and connects to MongoDB before listening.

`GET /health` reports whether MongoDB is connected. Helmet applies standard HTTP security headers. Authentication requests are limited to 20 per IP per 15 minutes, public lead submissions to 30, and public complaint and review submissions to 10 each. The current limiter uses in-memory storage; multi-instance deployments should configure a shared store such as Redis.

All API routes use the `/api/v1` prefix. Send JSON requests with `Content-Type: application/json`. Protected endpoints accept the `accessToken` HttpOnly cookie or `Authorization: Bearer <access-token>`. Successful responses use `{ "statusCode", "message", "data", "success" }`; errors use `{ "statusCode", "message", "success", "error" }`.

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Liveness/readiness check; returns `503` while MongoDB is disconnected |

## Authentication routes

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/register` | Current code: public | Register a user |
| `POST` | `/api/v1/auth/login` | Public | Login and set access/refresh cookies |
| `GET` | `/api/v1/auth/me` | Authenticated | Return the current logged-in user profile without password or token fields |
| `POST` | `/api/v1/auth/logout` | Authenticated | Clear token cookies |
| `POST` | `/api/v1/auth/refresh-token` | Valid refresh cookie | Rotate access and refresh tokens; access token may be expired |
| `POST` | `/api/v1/auth/change-password` | Authenticated | Change own password; required before a new employee account can access other routes |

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

Authentication business logic lives in `src/services/auth.service.js`; the controller handles HTTP input, cookies, and shared response formatting. Public registration always creates a customer account regardless of a supplied `role`. Auth responses remove the password field. Token refresh validates the HttpOnly refresh cookie directly and does not require a still-valid access token.

## Service catalog: categories and services

Public clients can browse only active, non-archived categories and services. Admins/managers can list inactive records, create/update catalog data, toggle active state, and archive records. Archiving is soft deletion so historical bookings, leads, employee skills, and reviews retain their references. A category with active services cannot be archived; deactivate or archive its services first. A service cannot be activated while its category is inactive. Service prices use the persisted legacy field `staringPrice`; API writes accept the correctly spelled `startingPrice` (responses expose both through a compatibility virtual).

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/categories` | Public | List active categories; supports `search`, `page`, and `limit` |
| `GET` | `/api/v1/categories/:id` | Public | Read an active category |
| `GET` | `/api/v1/categories/admin` | Admin/manager | List active and inactive categories |
| `GET` | `/api/v1/categories/admin/:id` | Admin/manager | Read an inactive category |
| `POST` | `/api/v1/categories` | Admin/manager | Create a category |
| `PATCH` | `/api/v1/categories/:id` | Admin/manager | Edit category details |
| `PATCH` | `/api/v1/categories/:id/status` | Admin/manager | Set `{ "isActive": true|false }` |
| `DELETE` | `/api/v1/categories/:id` | Admin/manager | Soft archive a category |
| `GET` | `/api/v1/services` | Public | List active services; supports `categoryId`, `search`, `page`, and `limit` |
| `GET` | `/api/v1/services/:id` | Public | Read an active service and its active category |
| `GET` | `/api/v1/services/admin` | Admin/manager | List active and inactive services |
| `GET` | `/api/v1/services/admin/:id` | Admin/manager | Read an inactive service |
| `POST` | `/api/v1/services` | Admin/manager | Create a service in an active category |
| `PATCH` | `/api/v1/services/:id` | Admin/manager | Edit service details |
| `PATCH` | `/api/v1/services/:id/status` | Admin/manager | Set `{ "isActive": true|false }` |
| `DELETE` | `/api/v1/services/:id` | Admin/manager | Soft archive a service |

Category creation payload:

```json
{
  "categoryname": "Air Conditioning",
  "description": "Installation, repair, and maintenance",
  "image": "https://cdn.example.com/categories/ac.webp",
  "sortorder": 1
}
```

Service creation payload:

```json
{
  "servicename": "Split AC deep cleaning",
  "category": "<categoryObjectId>",
  "description": "Indoor and outdoor unit cleaning",
  "image": "https://cdn.example.com/services/ac-cleaning.webp",
  "startingPrice": 1499,
  "durationMinutes": 90,
  "warrantyDays": 30,
  "sortorder": 1
}
```

Slugs are generated from names when omitted; explicitly supplied slugs must be unique. Lists return `{ "items": [...], "pagination": { "page", "limit", "total", "pages" } }`. `limit` is 1–100. Renaming a record does not change its existing slug automatically.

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
| `PATCH` | `/api/v1/bookings/:id` | Edit schedule, address, or notes; schedule/address edits are restricted to unassigned bookings |
| `DELETE` | `/api/v1/bookings/:id` | Archive an unassigned pending/confirmed booking; preserves customer and lead links |
| `POST` | `/api/v1/bookings/:id/restore` | Restore an archived unassigned pending/confirmed booking |

### Convert a confirmed lead

`GET /api/v1/bookings/eligible-leads` supplies the queue. To create a booking:

```json
{
  "notes": "Customer will confirm a convenient appointment time"
}
```

The lead must have status `confirmed`. Category and service are taken from the lead. The API resolves the customer by normalized phone and email, rejects conflicting contact matches, and links the lead and booking into customer history. A lead can only be converted once. The booking starts as `pending`; `scheduleAt` and the service address (`address` or the customer's `customerAddressId`) may be omitted during conversion and added later with `PATCH /api/v1/bookings/:id`. An employee cannot be assigned until both are set. If supplied, `scheduleAt` must be valid and only one address field may be provided. `amount` defaults to the selected service's starting price (or `0`), and `notes` is optional.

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
  "address": {
    "label": "home",
    "line": "22 Park Street",
    "line2": "Flat 4B",
    "area": "Sector 18",
    "city": "Noida",
    "state": "Uttar Pradesh",
    "pincode": "201301",
    "country": "India",
    "landmark": "Near City Centre",
    "instructions": "Call on arrival"
  },
  "amount": 1200,
  "notes": "Customer called directly"
}
```

Customer `firstName` and `phone`, plus `category`, `service`, `scheduleAt`, and either a complete `address` object or a saved `customerAddressId`, are required. A new structured address must include `line`, `area`, `city`, `state`, and `pincode`; it is saved on the resolved customer (or reuses an identical saved address), and its ID plus a readable address snapshot are stored on the booking. Email is optional for phone callers. A saved address ID must belong to the resolved customer. The service must be active and belong to the selected active category. If omitted, `amount` uses the service starting price when available, otherwise `0`.

Direct-call bookings also start as `pending`. Confirm with `POST /api/v1/bookings/:id/confirm`; an optional note can be supplied:

```json
{ "note": "Customer confirmed the appointment for Saturday morning." }
```

## Customer management

The admin/manager customer module keeps one profile linked to its leads, bookings, complaints, reviews, employee feedback, payments, and saved addresses. Phone is the primary matching key; formatting punctuation is normalized when matching legacy records. Email and phone resolving to separate profiles returns a conflict for staff to reconcile instead of merging two customers silently. Existing customers with no email remain supported for direct phone bookings.

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/customers` | Admin/manager | Search/filter customers with booking/complaint/review/payment totals |
| `POST` | `/api/v1/customers` | Admin/manager | Create a customer profile |
| `GET` | `/api/v1/customers/:id` | Admin/manager | Read contact details, saved addresses, notes, and lifetime summary |
| `PATCH` | `/api/v1/customers/:id` | Admin/manager | Update contact info, notes, tags, or source |
| `PATCH` | `/api/v1/customers/:id/status` | Admin/manager | Activate/deactivate; deactivation requires no active booking or complaint |
| `DELETE` | `/api/v1/customers/:id` | Admin/manager | Soft archive; blocked by active bookings or complaints |
| `POST` | `/api/v1/customers/:id/restore` | Admin/manager | Restore an archived customer if contact identity is still unique |
| `GET` | `/api/v1/customers/:id/history` | Admin/manager | Paginated booking, lead, complaint, review, payment, and employee-feedback history |
| `POST` | `/api/v1/customers/:id/addresses` | Admin/manager | Add a saved service address |
| `PATCH` | `/api/v1/customers/:id/addresses/:addressId` | Admin/manager | Edit a saved address |
| `POST` | `/api/v1/customers/:id/addresses/:addressId/default` | Admin/manager | Make an address the one default address |
| `DELETE` | `/api/v1/customers/:id/addresses/:addressId` | Admin/manager | Remove a saved address; promotes another address if it was default |

List filters: `search`, `isActive=true|false`, `source`, `from`, `to`, `includeArchived=true|false`, `page`, and `limit` (1–100). The default excludes archived customers. `GET /:id/history` accepts `type=all|bookings|leads|complaints|reviews|payments|employeeFeedback`; each section has independent pagination metadata for the requested page and limit.

Create customer payload (email is optional):

```json
{
  "firstName": "Aman",
  "lastname": "Verma",
  "phone": "+91 98765 43210",
  "email": "aman@example.com",
  "source": "phone",
  "tags": ["repeat-customer", "hvac"],
  "notes": "Prefers afternoon appointments"
}
```

Saved address payload:

```json
{
  "label": "home",
  "name": "Aman Verma",
  "phone": "9876543210",
  "line": "Flat 12, Tower B",
  "area": "Sector 21",
  "city": "Noida",
  "state": "Uttar Pradesh",
  "pincode": "201301",
  "landmark": "Near City Park",
  "instructions": "Call on arrival",
  "location": { "latitude": 28.58, "longitude": 77.32 },
  "isDefault": true
}
```

Customer addresses require `line` and `area`; only one may be default, and the first saved address becomes default automatically. Direct-call and lead-conversion booking payloads may supply `customerAddressId` instead of free-form `address`; the booking retains an address text snapshot and the selected saved-address ID. When contact fields match multiple existing profiles or match separate profiles, the API returns `409` and requires duplicate reconciliation before proceeding. If an existing customer login account matches the profile, contact/name edits and active/archive changes synchronize to that account; changing an account email to empty is rejected.

Only pending bookings can be confirmed. Booking status history records creation, confirmation, assignment, employee response, and work progression. Deleting an eligible unassigned pending/confirmed booking archives it; admins/managers can restore it with `POST /api/v1/bookings/:id/restore`.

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

Only an authenticated admin or manager can call this endpoint. It verifies that the selected user has role `employee`, requires a `confirmed` booking (or an already assigned/accepted booking for reassignment), checks the employee profile's active status, availability, configured service skill/area, working schedule, blocked dates, and overlapping bookings, then sets `assignedTo`, changes the status to `assigned`, and records assignment and status history. If an employee rejects an assignment with a reason, the booking returns to `confirmed` for reassignment. Conditional updates prevent a concurrent assignment from silently replacing another one.

Booking edits only accept non-empty `scheduleAt`, `address`, and `notes` fields. Schedule or address changes are rejected after employee assignment so availability checks cannot be bypassed. Reassigning an accepted booking releases the previous employee's busy state when they have no other active assignments.

Booking edit payload example:

```json
{
  "scheduleAt": "2026-12-21T14:00:00+05:30",
  "notes": "Technician should bring a ladder"
}
```

Allowed edit fields: `scheduleAt`, `address`, and `notes`. Use the dedicated assignment endpoint to change the assigned employee; status transitions use the employee job routes below. `amount` is the current total and is changed only through booking pricing routes. Booking statuses include `pending`, `confirmed`, `assigned`, `accepted`, `on_the_way`, `inprogress`, `completed`, `cancelled`, and `closed`. Admins/managers can cancel with `POST /api/v1/bookings/:id/cancel` and close with `POST /api/v1/bookings/:id/close`; both require `{ "reason": "..." }` (5–500 characters), saved to status history. Cancellation is limited to pending, confirmed, or not-yet-accepted assigned bookings with no recorded payment. Closure is limited to completed, price-finalized bookings whose paid amount covers the total and matches any payment records. The API does not issue refunds; bookings with payments must be reconciled before cancellation.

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

## Employee management

Employees are login accounts with role `employee`, plus a separate Employee profile for employment details, skills, credentials, weekly hours, and blocked dates. Admin/manager routes manage that profile. Employee IDs in these routes are Employee profile IDs; booking assignment uses the linked `user._id`.

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/employees` | Admin/manager | Create employee login and profile |
| `GET` | `/api/v1/employees` | Admin/manager | Search/filter by status, availability, service, area, department; includes booking and review metrics |
| `GET` | `/api/v1/employees/available?serviceId=...&scheduleAt=...&address=...` | Admin/manager | Find active, qualified employees who can take a booking at that time |
| `GET` | `/api/v1/employees/:id` | Admin/manager | View full profile, employment details, and metrics |
| `PATCH` | `/api/v1/employees/:id` | Admin/manager | Update contact, skills, credentials, schedule, and profile details |
| `PATCH` | `/api/v1/employees/:id/status` | Admin/manager | Activate, deactivate, place on leave, or suspend |
| `POST` | `/api/v1/employees/:id/reset-password` | Admin/manager | Issue a temporary password; employee must change it |
| `GET` | `/api/v1/employees/:id/work-history` | Admin/manager | View assigned bookings, complaints, reviews, and attendance |
| `GET` | `/api/v1/employees/:id/attendance` | Admin/manager | View attendance by date range |
| `GET` | `/api/v1/employees/:id/rejects` | Admin/manager | View rejected assignment history with reasons |
| `GET` | `/api/v1/employees/me` | Employee | View own profile and performance metrics |
| `PATCH` | `/api/v1/employees/me` | Employee | Update own name, phone, address, and emergency contact |
| `PATCH` | `/api/v1/employees/me/availability` | Employee | Set self-service availability to available or offline |
| `GET` | `/api/v1/employees/me/work-history` | Employee | View own work history |
| `GET` | `/api/v1/employees/me/reviews` | Employee | View approved customer reviews |
| `POST` | `/api/v1/employees/me/attendance/check-in` | Employee | Clock in for the business-local date |
| `POST` | `/api/v1/employees/me/attendance/check-out` | Employee | Clock out and optionally record a note |
| `GET` | `/api/v1/employees/me/attendance` | Employee | View own attendance by date range |
| `GET` | `/api/v1/employee/home` | Employee | View current jobs, workload/review counts, and today's attendance |
| `POST` | `/api/v1/employee/jobs/:id/photos` | Assigned employee | Add before/after proof photo URL and optional caption |
| `POST` | `/api/v1/employee/jobs/:id/payment` | Assigned employee | Record a cash or UPI payment against the completed balance |

Create employee payload example:

```json
{
  "firstname": "Aman",
  "lastname": "Verma",
  "email": "aman.tech@example.com",
  "phone": "9876543210",
  "temporaryPassword": "ChangeMe123",
  "jobTitle": "Senior AC Technician",
  "department": "HVAC",
  "employmentType": "full_time",
  "skills": ["<serviceObjectId>"],
  "serviceAreas": ["Indiranagar", "Whitefield"],
  "availability": "available",
  "weeklyAvailability": [
    { "dayOfWeek": 1, "isWorkingDay": true, "startTime": "09:00", "endTime": "18:00" },
    { "dayOfWeek": 0, "isWorkingDay": false }
  ],
  "emergencyContact": { "name": "Riya Verma", "relationship": "Sibling", "phone": "9876501234" }
}
```

Weekly days use `0` for Sunday through `6` for Saturday and times use `HH:mm`. When omitted, availability defaults to Monday–Saturday, 09:00–18:00 in `BUSINESS_TIMEZONE` (default `Asia/Kolkata`). Assignment checks active employment/account, manual availability, service skill (when skills are configured), service area (when configured), working hours, blocked dates, service duration, and overlapping assigned work. Deactivation is rejected while the employee has assigned/accepted/in-progress bookings, and deactivated accounts are rejected by authentication middleware immediately. Accepting a booking marks the employee busy; rejection or completion releases them as available. Employee assignment counters update alongside those actions. Check-in is limited to one record per local date; a check-out closes the open attendance record. Photo endpoints accept asset URLs from the API’s direct upload endpoint; uploads are stored on the service filesystem (configure a persistent volume).

Employee job progression is `assigned → accepted → on_the_way → inprogress → completed`. Rejecting requires `{ "reason": "..." }` and returns the booking to `confirmed` for reassignment. Completion requires a finalized customer-approved amount, completion notes, and both a before and after proof photo. Proof photos use `{ "kind": "before|after", "url": "https://...", "caption": "optional" }`; before photos are accepted before/during work and after photos during/after work. Employee-authored customer feedback is a separate one-time rating/message about the customer. Payment collection is allowed only after completion and price finalization, and only up to the remaining amount. Payload: `{ "amount": 1200, "method": "upi", "reference": "UPI-transaction-id", "note": "optional" }` (`reference` is required for UPI); cash uses `method: "cash"`. Partial and full balances are reflected in `paidamount` and `paymentStatus` on the booking; payment records remain in employee job/work history.

## Customer reviews

Customer reviews are separate from the employee-authored `customerFeedback` on a booking. A customer review rates the service/employee; it must belong to a completed booking and is hidden from public listings until an admin/manager approves it. A booking can receive one customer review.

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/reviews/intake` | Public, rate limited | Submit using booking number and registered phone |
| `POST` | `/api/v1/reviews/intake/status` | Public, rate limited | Retrieve own review status using booking number and registered phone |
| `PATCH` | `/api/v1/reviews/intake` | Public, rate limited | Edit a public pending/rejected review and resubmit it |
| `GET` | `/api/v1/reviews/public` | Public | List approved reviews; optional `serviceId`, `employeeId`, `limit` filters |
| `GET` | `/api/v1/reviews/public/summary` | Public | Approved average rating, count, and star distribution |
| `GET` | `/api/v1/reviews/mine/reviewable-bookings` | Customer | List completed bookings not yet reviewed |
| `GET` | `/api/v1/reviews/mine` | Customer | View own reviews and moderation status |
| `POST` | `/api/v1/reviews` | Customer | Submit a review for an owned completed booking |
| `PATCH` | `/api/v1/reviews/:id` | Review author | Edit own pending/rejected review and resubmit |
| `GET` | `/api/v1/reviews` | Admin/manager | Search reviews by status, service, employee, and rating |
| `GET` | `/api/v1/reviews/:id` | Admin/manager | View review and moderation history |
| `PATCH` | `/api/v1/reviews/:id/moderation` | Admin/manager | Approve, reject, or hide a review |
| `POST` | `/api/v1/reviews/:id/response` | Admin/manager | Add a public business response to an approved review |

Review payload (signed-in customer):

```json
{
  "bookingId": "<completedBookingObjectId>",
  "rating": 5,
  "title": "Excellent repair",
  "message": "The technician arrived on time and the AC is cooling well again."
}
```

Customers can also use the public intake with `bookingNumber` and the phone on the booking. Both flows require a completed service, an assigned employee, and an unused booking review slot. Reviews enter `pending`; moderators set `approved`, `rejected`, or `hidden`. Public review listings never include customer contact details. Rejected reviews can be edited by their author and return to moderation. An admin response is visible alongside the approved review. Employee rating metrics use approved reviews only.

Public website intake payload (no customer login is required):

```json
{
  "bookingNumber": "BK-1765812600000-4832",
  "phone": "9876543210",
  "rating": 5,
  "title": "Excellent repair",
  "message": "The technician arrived on time and the AC is cooling well again."
}
```

Status lookup payload is `{ "bookingNumber": "BK-...", "phone": "9876543210" }`; edit uses the same credentials plus `rating`, optional `title`, and `message`. The public route is rate limited. For customers who do have an account, the API offers reviewable-booking lookup, private review status/history, and edit/resubmit of pending or rejected reviews. Moderation history, business response, customer history, booking history, public approved review display, and employee review metrics all use the same review record.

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

## Leads, reporting, uploads, and audit

Lead listing supports `page`, `limit` (up to 100), `search`, `status`, `category`, `service`, `from`, and `to`. Add a follow-up with `POST /api/v1/leads/:id/follow-ups` and `{ "note": "Customer asked for a call next week", "nextFollowUpAt": "2026-12-24T10:00:00Z" }`. Moving a lead to `lost` requires `lostReason`; the reason remains on the record if the lead is later reopened. Lead deletion is archival; admins/managers can restore an unconverted lead using `POST /api/v1/leads/:id/restore`.

`GET /api/v1/reports/overview?from=YYYY-MM-DD&to=YYYY-MM-DD` returns booking, lead, complaint counts by status, active customer/employee totals, and booked/collected amount. Admins/managers may view this overview. `GET /api/v1/audit-events?page=1&limit=50` is admin-only and returns successful authenticated write requests with actor, route, status, IP, and timestamp. Audit write failures are logged and do not fail the original request.

Upload files directly to this API using `POST /api/v1/uploads` with the raw file bytes as the request body and `Content-Type: image/jpeg`, `image/png`, `image/webp`, or `application/pdf`. Admins, managers, and employees may upload; files are limited by `MAX_UPLOAD_BYTES` (default 10 MB; maximum 100 MB), signature checked, assigned a random name, and saved under `UPLOAD_DIR` (default `<project>/uploads`). The returned `/uploads/:filename` URL requires authentication. Configure `UPLOAD_DIR` on persistent service storage before deployment; this implementation does not use a third-party storage provider.

Booking and lead deletion now archives records and has restore routes for eligible records. Customer address removal is archival so booking snapshots and address history remain intact. Employee job routes enforce the employee role at routing and controller boundaries. Shared schema middleware is available and used for lead follow-ups; older controllers retain their existing field-specific validation. The test suite covers shared request validation, authorization, HTTP route guards, refresh-cookie flow, and booking close/cancel validation. It does not currently execute database-backed full lifecycle flows. Transactions have not yet been added to multi-document workflows; MongoDB transactions require a replica set or sharded deployment. Refunds, warranty automation, notifications, calendar/reminders, invoices/earnings reports, upload cleanup/retention, a shared multi-instance rate-limit store, and broader API/database integration tests remain planned. See [PROJECT_FLOW.md](PROJECT_FLOW.md) for the roadmap and workflow status.
