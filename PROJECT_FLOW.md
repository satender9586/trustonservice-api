# Project Flow — TrustOnServices Home Service Management System

Last reviewed: 17 December 2026

The product scope and target business rules follow `Home_Service_System_Design.pdf`. This file tracks what the API currently implements and how it maps to that design. Update it whenever routes, payloads, schemas, or workflow behavior change. See [README.md](README.md) for the implemented API route and payload reference.

## Project status

This checkout is the Node.js, Express, and Mongoose API project. It connects to MongoDB and contains authentication, category/service catalog management, lead management, confirmed-lead-to-booking conversion, direct-call booking creation, employee account/profile/schedule/attendance and booking workflows, customer review moderation, and complaint follow-up cases linked to completed bookings. Booking, private lead, employee administration, review moderation, catalog writes, and admin complaint routes enforce authenticated role access.

The attached design document is the long-term product reference: admin and employee panels, customer history, lead follow-up/conversion, booking assignment and execution, payments, complaints/warranty, activity logging, and role-based access. Employee booking execution, payment records, and the customer-review moderation lifecycle are implemented. Warranty automation, notifications, and some administration modules remain planned. Current route behavior and request bodies are documented in [README.md](README.md).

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
  J --> K[Complete service, notes, and proof photos]
  K --> T[Employee records cash or UPI payment]
  K --> R[Customer submits a service review]
  R --> S[Admin moderates; approved reviews affect employee rating]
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
4. Convert one with `POST /api/v1/bookings/from-lead/:leadId`. Schedule and service address are optional at conversion and can be added to the pending booking afterward. The API reuses or creates the customer and links the booking to the lead; employee assignment requires both schedule and address.
5. Direct phone calls can create a booking with `POST /api/v1/bookings` and customer details in the same request. A complete address is saved to the customer profile and the booking references that saved address.
6. An admin/manager confirms the pending booking with `POST /api/v1/bookings/:id/confirm`, then assigns an employee.
7. The assigned employee sees that booking in `/api/v1/employee/jobs`, accepts or rejects it, and updates its work status. Rejection returns it to `confirmed` for reassignment.
8. After completion, the customer can submit a complaint using the booking number and registered phone. The complaint is linked into booking and customer histories; the completed booking remains the record of the original service.
9. An admin/manager assigns the complaint to an employee. The employee adds notes and marks it resolved with a resolution message; staff close it or reopen it if the issue returns.
10. After a completed service, the customer can submit a star rating and review. Both account and phone-verified reviews require a completed booking; approved reviews appear publicly and count toward employee rating metrics.

### Implemented booking and employee lifecycle

`pending → confirmed → assigned → accepted → on_the_way → inprogress → completed`

Employee rejection returns an assigned booking to `confirmed` with the reason retained in assignment history. Employees can record before/after proof URLs, complete with notes after final price approval, and collect cash/UPI payments after completion. Payment records update `paidamount` and `paymentStatus` (`unpaid`, `partial`, `paid`); payment does not currently add a `payment_received` booking status or close the booking. After inspection, the employee or admin can add customer-approved price items; the API calculates line totals and requires price finalization before completion. Assignment checks active employment/account, configured skills/areas, availability, weekly schedule, blocked dates, service duration, and overlapping work. Admins/managers can cancel pending, confirmed, or unaccepted assigned bookings using a required reason if no payment is recorded. They can close a completed booking using a required reason only after price finalization and full payment; payment records must reconcile with the booking paid amount. Cancellation is blocked when payment exists because refunds are not supported.

## Customers, employees, payments, and complaints

- Customers are managed through admin/manager CRUD, activation/archival, deduplicated phone-first identity matching, saved addresses/default selection, and paginated history across leads, bookings, complaints, reviews, payments, and employee feedback. Phone is normalized for legacy formatting; conflicting phone/email matches stop for staff reconciliation.
- Direct-call booking creates or reuses a customer and links the booking to the profile. Staff can use an existing saved address; bookings retain both the selected address ID and a text snapshot so later edits do not change service history.
- Public catalog reads show active categories/services. Admin/manager routes create, edit, activate/deactivate, list inactive entries, and soft-archive categories and services; services must belong to an active category when created or activated.
- Admins/managers can create employee accounts and profiles; temporary passwords are hashed and employees must change them before using protected routes. Profiles hold service skills, service areas, employment status, availability, credentials, contact/emergency details, weekly schedule, blocked dates, and attendance. Employees can update limited personal details and availability, view home/job/work/complaint/review/attendance history, check in/out, accept/reject assignments, progress jobs, attach proof photo URLs, and collect payments. Admins can view work/rejection history and attendance or deactivate/suspend employees; deactivation is blocked while assigned work or attendance is active.
- Booking routes are restricted to authenticated admins/managers; employee routes limit job views and actions to the authenticated employee's current assignments. Booking and employment status history is retained. Employees must provide a reason to reject; rejection returns the booking to `confirmed` for reassignment. Assignment counters and busy/available state follow acceptance, rejection, completion, and accepted-job reassignment. Admin edits cannot change schedule/address after assignment without using availability-checked reassignment. Employees can add inspection-based price items with customer approval and save completed-job feedback on both booking and customer. Employees upload image/PDF bytes directly to the API service; files are saved under `UPLOAD_DIR`, with random names, MIME signature checks, size limits, and authenticated read URLs. Configure persistent service storage before deployment.
- Customer reviews can be submitted by a signed-in customer or with a completed booking number and registered phone. Public customers can check review status and edit pending/rejected submissions using the same booking/phone pair. A unique review per booking enters moderation; only approved reviews are public and included in employee rating metrics. Admins can respond, and customer edits and moderation actions are recorded in review history.
- Complaint intake, assignment, employee notes/resolution, admin closure/reopening, and booking/customer links are implemented. Payment collection records, a basic operations overview, and audit event capture/read routes are implemented; refunds, warranty automation, notifications, detailed report modules, and activity log business context are not implemented in this API.
- Lead and booking deletion are archival with restricted restore operations. Customer address removal is also archival; hard deletes are limited to compensating cleanup after failed record creation/payment writes.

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

MongoDB is the source of truth. The app validates environment settings, connects to MongoDB before listening, sets request/body limits, restricts credentialed CORS to configured origins, applies Helmet security headers and auth/lead rate limits, and handles health checks, 404s, request errors, and graceful shutdown. Access and refresh tokens are sent as HttpOnly cookies by the auth controller; the middleware also accepts a Bearer access token. Booking routes and private lead routes require admin/manager roles; public lead creation is available for the website enquiry form. Employee job routes require the employee role and scope records to the current assignee. Authentication and booking workflows are in services; controllers use the shared `utils/responseHandler.js`. Public registration creates customer accounts only and auth responses omit passwords. Protected route role gates were reviewed and employee job routes enforce the employee role at routing. Multi-instance rate limiting still needs a shared store.

## Development phases

Roadmap follows the attached design and is not a claim that these features exist today.

| Phase | Scope | State |
| --- | --- | --- |
| MVP foundation | Auth, role checks, users/employees, categories/services, customers, leads and follow-ups | Partial: auth, catalog CRUD, customer CRUD/address/history, and lead routes exist; systematic role coverage remains |
| MVP operations | Lead conversion, bookings, assignment history, employee acceptance/rejection, job updates, inspection pricing, completion, payments, dashboard, activity log writes | Partial: lead conversion, booking CRUD, full employee execution/payment recording, itemized pricing, reasoned admin close/cancel, basic overview reporting, and audit capture exist; transactions and broad API integration tests remain pending |
| Phase 2 | Complaints/warranty, calendar, reports, activity log viewer, notifications, reminders, earnings and invoices | Partial: complaint follow-up cases and a basic overview endpoint are implemented; warranty automation, detailed reporting, notifications, and calendar/reminders remain planned |
| Phase 3 | Online payments, WhatsApp, customer login, multi-branch and mobile apps | Planned |

## Development checks

```sh
npm install
npm run dev
```

The API package provides `npm start`, `npm run dev`, and `npm test`. Tests cover role guards, HTTP smoke behavior, refresh-token requests, and close/cancel service validations; full database-backed lifecycle integration requires a dedicated test database.

## Next steps

- [x] Fix auth model/controller integration, restrict public registration to customer accounts, and redact passwords.
- [x] Review protected route roles and enforce employee role on employee job endpoints.
- [x] Implement service/category CRUD, active state, filtering, and soft archive.
- [x] Implement customer CRUD, contact deduplication, address book/default handling, archive/restore, and linked history.
- [x] Add lead follow-up records, lost reason, search/filter/pagination, and safe conversion behavior.
- [x] Add admin cancellation/closure endpoints with reasons and full-payment validation (refunds remain unsupported).
- [x] Add employee job routes for assigned work, accept/reject, status progression, completion notes, proof photo metadata, payment collection, and customer feedback.
- [x] Add employee/admin-approved additional price items, running totals, and price finalization before job completion.
- [x] Add employee availability checks, available-employee lookup, and employee profile/skills routes.
- [x] Add customer review submission, moderation, public display, business response, and employee/customer history links.
- [x] Add employee payment records and booking paid-balance state; receipt handling is limited to cash/UPI collection.
- [x] Add customer complaint intake, admin assignment/closure/reopening, employee resolution, and booking/customer history links.
- [ ] Add warranty eligibility rules and automated warranty claim handling.
- [x] Archive lead/booking deletes with restore routes and add authenticated mutation audit events.
- [x] Add direct-to-service uploads with MIME signature checks and authenticated file reads.
- [x] Add admin/manager operations overview and initial request-schema middleware/tests.
- [ ] Add transactions for multi-document writes when deployed on a MongoDB replica set/sharded cluster; expand API integration and workflow tests.
- [ ] Add warranty automation, notifications, calendar/reminders, detailed analytics, invoices/earnings, file retention, and shared rate-limit storage.
- [x] Add shared success/error response helpers and use services for auth, pricing, and employee booking workflows.
- [ ] Extend shared request schemas across all controllers; add remaining query indexes after reviewing production query plans.
- [ ] Keep [README.md](README.md) and this project flow in sync whenever an API contract or workflow changes.
