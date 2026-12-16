# Project Flow — TrustOnServices

Last reviewed: 16 December 2026

This document tracks the implemented application flow, current data boundaries, and the next development steps. Update the status sections as features are completed.

## Project status

The current checkout is a React, TypeScript, Vite, and Tailwind admin frontend. Core customer, service, employee, booking, and complaint screens are implemented as a browser-based prototype. The API server and database are not part of this checkout yet.

The backend files shown in some IDE tabs (`app.js`, `src/models/*.model.js`, and `src/controllers/*`) are not currently present on disk in this repository. Treat model, controller, database, and API endpoint work as pending until those files are saved here.

## Application entry and navigation

```mermaid
flowchart TD
  A[main.tsx] --> B[App.tsx]
  B --> C[Shared providers]
  C --> D[React Router]
  D --> E[Dashboard]
  D --> F[Workspace: Customers]
  D --> G[Workspace: Bookings]
  D --> H[Workspace: Complaints]
  D --> I[Business: Services]
  D --> J[Business: Employees]
  D --> K[Business: Reviews and Finance]
  D --> L[Administration: Settings]
```

The sidebar groups routes into Overview, Workspace, Business, and Administration. Service Operations are represented through separate Bookings and Complaints pages. There is no Jobs page. The login screen is reachable at `/login`, but sign-in is not connected to a real authentication API yet.

## Booking flow

Staff can create a booking from a customer call in **Workspace → Bookings → Create booking**.

1. Select an existing customer or add a new caller profile.
2. Select an active service. Price, tax, category, and estimated duration come from the service catalog.
3. Enter the service location, preferred date and time, customer instructions, and internal notes.
4. Set priority, booking source, payment details, and optional employee assignment.
5. Save the booking. It appears in the queue and has a detail page with an activity history.
6. Confirm and assign the booking, then move it to **In progress** when work begins.
7. Record the completion summary, materials used, and customer handover. Completing the service moves the booking to **Completed**.
8. If an issue is reported after completion, staff can reopen the booking with a reason and log a complaint linked to that booking.

```mermaid
flowchart LR
  A[Customer call] --> B{Existing customer?}
  B -- Yes --> C[Select customer]
  B -- No --> D[Create customer profile]
  C --> E[Choose active service]
  D --> E
  E --> F[Schedule and assign]
  F --> G[Confirmed / Assigned]
  G --> H[In progress]
  H --> I[Record completion]
  I --> J[Completed]
  J -->|Issue after service| K[Reopen with reason]
  K --> L[Follow-up work or linked complaint]
```

## Customer and complaint flow

- Customer records created during booking are added to the customer directory.
- Customer profiles link to their bookings, recorded service history, and complaints.
- Complaints have their own queue and detail page. A complaint can be linked to its customer and booking, assigned to an employee, updated through investigation, and closed with a resolution.
- Booking details provide a shortcut to create a complaint against the originating booking.

## Service and employee flow

- Services are managed under **Business → Service Management**.
- Staff can add or edit service details, prices, tax, duration, coverage, and preparation notes.
- Availability can be **Active**, **Inactive**, or **Draft**. Only active services are offered in the booking form.
- Employee directory records link to employee detail pages, including schedule, credentials, attendance, and clickable work history.
- Work history can link to a related customer, booking, or complaint when the reference is available.

## Current data flow and persistence

```mermaid
flowchart LR
  A[Page / form] --> B[Feature context]
  B --> C[Seed data or user action]
  B --> D[Browser localStorage]
  E[Future API controllers] -. pending .-> F[Database]
```

Customer, booking, service, employee, and operations data are held in React contexts and saved to browser `localStorage`. This keeps the prototype state after a reload in the same browser, but it does not provide shared data between staff or devices. Seed data is defined under `src/services`.

Authentication is also pending. Do not put access or refresh tokens in `localStorage` or `sessionStorage`. When the backend is added, have it set an `HttpOnly`, `Secure`, `SameSite` session cookie and configure frontend API calls to send credentials. The server must validate the session and authorize every protected API request.

## Routes

| Route | Purpose |
| --- | --- |
| `/login` | Login UI; API authentication is not connected |
| `/dashboard` | Operations overview |
| `/customers` and `/customers/:customerId` | Customer directory and complete customer profile |
| `/services` and `/services/:serviceId` | Service catalog and service setup |
| `/bookings` and `/bookings/:bookingId` | Booking queue, assignment, completion, and reopening |
| `/complaints` and `/complaints/:complaintId` | Complaint queue and case management |
| `/employees` and `/employees/:employeeId` | Employee directory and full profile |
| `/reviews`, `/finance`, `/reports`, `/settings` | Business and administration screens; these still use generic prototype data |

## Development checks

```sh
npm install
npm run dev
npm run lint
npm run build
```

At the time of this review, `npm run lint` and `npm run build` both pass.

## Next steps

- [ ] Save the backend entry point, schemas, and controllers into this repository.
- [ ] Choose and configure the database, environment variables, and server start command.
- [ ] Define API contracts for login/session, customers, services, bookings, employees, and complaints.
- [ ] Implement cookie-based authentication and protected API authorization.
- [ ] Replace browser-only persistence with API requests and handle loading, empty, validation, and error states.
- [ ] Replace generic Reviews, Finance, Reports, and Settings tables with their real workflows.
- [ ] Add automated tests for schema validation, booking lifecycle, reopening, and complaint linkage.
