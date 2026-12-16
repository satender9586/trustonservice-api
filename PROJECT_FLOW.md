# Project Flow — TrustOnServices Home Service Management System

Last reviewed: 16 December 2026

The product scope and target business rules follow `Home_Service_System_Design.pdf`. This file tracks what the API currently implements and how it maps to that design. Update it whenever routes, payloads, schemas, or workflow behavior change. See [README.md](README.md) for the implemented API route and payload reference.

## Project status

This checkout is the Node.js, Express, and Mongoose API project. It connects to MongoDB and contains authentication, lead management, confirmed-lead-to-booking conversion, direct-call booking creation, employee booking workflows, and complaint follow-up cases linked to completed bookings. Booking, private lead, and admin complaint routes require a valid access token and staff role.

The attached design document is the long-term product reference: admin and employee panels, customer history, lead follow-up/conversion, booking assignment and execution, payments, complaints/warranty, activity logging, and role-based access. Payments, warranty automation, audit logging, and some administration modules are still planned. Current route behavior and request bodies are documented in [README.md](README.md).

## End-to-end business flow

```mermaid
flowchart TD
  A[Website enquiry or customer phone call] --> B[Create lead or direct booking]
  B --> C[Staff follow-up and notes]
  C --> D{Lead outcome}
  D -->|Confirmed| E[Lead appears in eligible bookings]
  D -->|Lost| F[Retain lead history]
  E --> G[Create booking and link customer]
  B -->|Direct phone booking| G
  G --> H[Assign employee]
  H --> I[Accept or reject]
  I -->|Reject with reason| H
  I -->|Accept| J[Work in progress]
  J --> K[Complete service and record proof]
  K --> L[Completed booking retained as service history]
  L --> M[Customer reports issue with booking number and phone]
  M --> N[Complaint linked to booking and customer]
  N --> O[Admin assigns employee]
  O --> P[Employee investigates and resolves]
  P --> Q[Admin closes case or reopens if issue returns]
```

The canonical design uses lead states `new → follow_up → converted/lost`. The current implementation follows the agreed API behavior that a lead becomes `confirmed` when staff approve it for booking. A confirmed lead appears in the booking queue until converted; successful conversion stores the booking reference on the lead so it cannot be booked twice. Keep this project-specific `confirmed` state unless the product owner later changes the status contract.

### Current lead-to-booking API flow

1. Create a lead through `POST /api/v1/leads/create-lead`.
2. Staff update its status through `PATCH /api/v1/leads/:id/status` with a required note. Set status to `confirmed` when ready to book.
3. The booking panel loads `GET /api/v1/bookings/eligible-leads` to show confirmed leads without bookings.
4. Convert one with `POST /api/v1/bookings/from-lead/:leadId`, providing the schedule and service address. The API reuses or creates the customer and links the booking to the lead.
5. Direct phone calls can create a booking with `POST /api/v1/bookings` and customer details in the same request.
6. An admin/manager confirms the pending booking with `POST /api/v1/bookings/:id/confirm`, then assigns an employee.
7. The assigned employee sees that booking in `/api/v1/employee/jobs`, accepts or rejects it, and updates its work status. Rejection returns it to `confirmed` for reassignment.
8. After completion, the customer can submit a complaint using the booking number and registered phone. The complaint is linked into booking and customer histories; the completed booking remains the record of the original service.
9. An admin/manager assigns the complaint to an employee. The employee adds notes and marks it resolved with a resolution message; staff close it or reopen it if the issue returns.

### Target booking lifecycle from the design

`pending → confirmed → assigned → accepted → on_the_way → inprogress → completed → payment_received → closed`

Employee rejection returns an assigned booking to `confirmed` with the rejection reason retained in assignment history. The employee API enforces `confirmed → assigned → accepted → on_the_way → inprogress → completed`, stores completion notes/time, and allows one employee-authored customer rating/message after completion. After inspection, the employee or admin can add customer-approved price items; the server recalculates the total and requires price finalization before completion. Cancellation is available before completion and must record a reason. Employee availability checks and cancellation reasons remain future work.

## Customers, employees, payments, and complaints

- Customers are identified and reused by email or phone in the current conversion code. The design calls for phone as the canonical identity and supports multiple addresses and full booking/complaint history.
- Direct-call booking creates or reuses a customer, then stores the booking reference in customer history.
- Booking routes are restricted to authenticated admins/managers; employee routes limit job views and actions to the authenticated employee's current assignments. Assignment sets `assignedTo` only to a user with role `employee` and appends assignment history. Booking status history is returned with booking details. Employees must provide a reason to reject; rejection returns the booking to `confirmed` for reassignment. Employees can add inspection-based price items with customer approval and save completed-job feedback on both booking and customer. Employee availability/active checks remain future work.
- Complaint intake, assignment, employee notes/resolution, admin closure/reopening, and booking/customer links are implemented. Payment handling, warranty automation, activity logs, notifications, and report routes are not yet implemented in this API.
- The design specifies soft deletion. Lead deletion is blocked after conversion, and booking deletion is restricted to unassigned pending/confirmed records, but allowed deletes are still hard deletes and should become soft deletes before production use.

## Current API and persistence

```mermaid
flowchart LR
  A[Admin panel or public enquiry form] --> B[Express routes]
  B --> C[Auth middleware for protected routes]
  C --> D[Controllers and validation]
  D --> E[Domain services]
  E --> F[Mongoose models]
  F --> G[(MongoDB)]
```

MongoDB is the source of truth. The app validates environment settings, connects to MongoDB before listening, sets request/body limits, restricts credentialed CORS to configured origins, applies Helmet security headers and auth/lead rate limits, and handles health checks, 404s, request errors, and graceful shutdown. Access and refresh tokens are sent as HttpOnly cookies by the auth controller; the middleware also accepts a Bearer access token. Booking routes and private lead routes require admin/manager roles; public lead creation is available for the website enquiry form. Employee job routes require the employee role and scope records to the current assignee. Authentication and booking workflows are in services; controllers use the shared `utils/responseHandler.js`. Public registration creates customer accounts only and auth responses omit passwords. Role authorization still needs a systematic pass on other protected modules. Multi-instance rate limiting needs a shared store.

## Development phases

Roadmap follows the attached design and is not a claim that these features exist today.

| Phase | Scope | State |
| --- | --- | --- |
| MVP foundation | Auth, role checks, users/employees, categories/services, customers, leads and follow-ups | Partial: auth and lead routes exist; role checks still need a systematic pass |
| MVP operations | Lead conversion, bookings, assignment history, employee acceptance/rejection, job updates, inspection pricing, completion, payments, dashboard, activity log writes | Partial: lead conversion, booking CRUD, employee workflow, and itemized pricing exist; payments, dashboard, and audit writes are pending |
| Phase 2 | Complaints/warranty, calendar, reports, activity log viewer, notifications, reminders, earnings and invoices | Partial: complaint follow-up cases are implemented; warranty automation and the other modules are planned |
| Phase 3 | Online payments, WhatsApp, customer login, multi-branch and mobile apps | Planned |

## Development checks

```sh
npm install
npm run dev
```

The API package currently provides `npm start` and `npm run dev`. The configured `npm test` command is only a placeholder and is not a test suite.

## Next steps

- [x] Fix auth model/controller integration, restrict public registration to customer accounts, and redact passwords.
- [ ] Add a systematic role-based access check to every protected route.
- [ ] Implement service/category CRUD and customer CRUD/history/address routes.
- [ ] Add lead follow-up records, lost reason, search/filter/pagination, and safe conversion behavior.
- [ ] Add employee active/availability checks; add admin cancellation/closure endpoints with reasons and payment validation.
- [ ] Add payment records and payment-state rules; close only fully paid bookings.
- [x] Add employee job routes for assigned work, accept/reject, status progression, completion notes, and customer feedback.
- [x] Add employee/admin-approved additional price items, running totals, and price finalization before job completion.
- [ ] Add employee availability checks, assignment calendar, and employee profile/skills routes.
- [x] Add customer complaint intake, admin assignment/closure/reopening, employee resolution, and booking/customer history links.
- [ ] Add warranty eligibility rules and automated warranty claim handling.
- [ ] Replace hard deletes with soft deletion and add audit logging.
- [x] Add shared success/error response helpers and use services for auth, pricing, and employee booking workflows.
- [ ] Add request validation schemas, indexes, transactions where supported, and API tests from the design checklist.
- [ ] Keep [README.md](README.md) and this project flow in sync whenever an API contract or workflow changes.
