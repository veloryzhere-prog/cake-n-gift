# Part 03 — Approval Workflow and Audit Governance

## Approval records

`admin_approval_requests` records:
- Request type.
- Entity type and optional entity ID.
- Reason.
- Bounded JSON payload.
- Requester.
- Status.
- Reviewer and review note.
- Created, reviewed and expiry timestamps.

Supported request types include refund, stock adjustment, price change, staff role change, staff deactivation and system change.

## Approval lifecycle

`pending` → `approved` or `rejected`; requests may also be cancelled or marked expired. The review RPC locks the target row, verifies reviewer permission, prevents self-review, rejects already-reviewed requests and marks expired requests as expired.

The UI provides:
- Review queue and status filters.
- New approval request form.
- Current user's submitted request list.
- Reviewer notes.
- Approve/reject actions.
- Expiry and review timestamps.

## Critical current limitation

An approved record is an approval decision record only. It does **not** automatically execute or authorize a downstream refund, price change, stock adjustment or role mutation. The relevant business module must later consume and validate the approval record within the same transaction as the sensitive operation. Until that integration exists, do not describe these operations as enforced by the approval engine.

## Audit governance

RBAC administration RPCs add audit entries for role creation, role permission changes, staff role changes, activation/deactivation and per-person overrides. Existing privileged Edge Functions continue to record relevant administrative actions through the service-role client.

The migration removes legacy broad staff and audit policies, requires the authenticated actor identity for direct authenticated audit inserts, restricts audit reads to `system.audit.read`, and disallows direct edit/delete operations through browser clients.

## Open audit items

- Review the historical `SECURITY DEFINER` functions and the nine warnings already recorded during Part 02; do not apply a blanket rewrite without understanding deployed dependencies.
- Consider migrating remaining direct audit inserts to purpose-specific audited RPCs where staff-facing clients still need to write them.
- Define retention, export and tamper-evidence policies with the business owner.
- Integrate approval IDs into the actual refund, stock, price and staff-change transactions in their respective workstreams.
