# DropSwift Security Specification (Phase 0 TDD)

## Data Invariants
1. **Booking Ownership & Pricing Integrity**: A booking cannot exist without valid `tripId` and `facilityId` documents. Customers can only create bookings for `request.auth.uid`, with `status == 'booked'` and `pricingConfirmed == false`. Customers cannot self-confirm weight or final due price.
2. **RBAC Without Custom Claims**: Admin rights come strictly from either the verified bootstrap email (`netcross.mm@gmail.com` with `email_verified == true`) or the existence of `/admins/{request.auth.uid}`. Users cannot assign themselves `role: 'admin'` or modify `/admins/*`.
3. **PII Isolation**: `/users/{userId}` and `/bookings/{bookingId}` contain PII (email, phone, recipient name/phone). Reads are restricted strictly to owner or admin. Only admins can list `/users`. Booking list queries enforce `resource.data.userId == request.auth.uid || isAdmin()`.
4. **Action-Based Updates & Terminal State Locking**: Customers may only edit `recipientName`, `recipientPhone`, `deliveryNotes`, `items`, `subtotal`, `handlingFee`, `totalAmount`, `totalMmkSnapshot`, `updatedAt` while `status == 'booked'`. Non-admins cannot mutate bookings in `received`, `in_transit`, `ready_for_pickup`, or `delivered`.
5. **Temporal Integrity & Path Hardening**: All document IDs match `^[a-zA-Z0-9_\-]+$` (max 128 chars). `createdAt` and `updatedAt` must equal `request.time` and `createdAt` is immutable on update.
6. **Bounded Arrays & Strict Keys**: `hasAll` + `hasOnly` enforce exact key sets on create. Arrays (`items`, `timeline`, `rateCard`) enforce max size limits and first-element map type checks.

## Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoofing on Booking Create**: Authenticated user `u1` creates booking with `userId: "u2"`.
2. **Self-Confirmed Pricing on Create**: Authenticated user `u1` creates booking with `pricingConfirmed: true` and `status: "received"`.
3. **Role Self-Escalation on Profile Create**: User `u1` creates `/users/u1` with `role: "admin"`.
4. **Role Self-Escalation on Profile Update**: User `u1` updates `/users/u1` changing `role` from `"user"` to `"admin"`.
5. **Shadow Field Injection (Ghost Field)**: User `u1` creates booking or updates profile with extra field `isVerified: true`.
6. **Unverified Admin Email Spoof**: Caller with `email: "netcross.mm@gmail.com"` and `email_verified: false` tries to write `/facilities/bkk-01`.
7. **Cross-Tenant PII Read**: User `u1` calls `get` or `list` on `/users/u2` or `/bookings` belonging to `u2`.
8. **Post-Receive Booking Tampering**: User `u1` updates or deletes their booking after status moved to `received` or `delivered`.
9. **Client Timestamp Forgery**: User `u1` creates a booking with client-supplied `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
10. **Orphaned Foreign Key**: User `u1` creates a booking referencing non-existent `tripId: "ghost-trip-999"`.
11. **Path ID Poisoning**: Attacker writes to `/bookings/bad$id/../../../` or an ID > 128 characters.
12. **Value Poisoning / Oversized Array**: User `u1` updates `recipientName` with a 5KB string or sends 100 items in `items` array.
