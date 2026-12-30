# NexusAI access-control review

This review describes the access checks implemented in the current backend. Run the automated tests with `npm test` in `server`.

## Organisation and resource scoping

- Ticket list and ticket detail queries apply the authenticated user's `orgId`.
- Customer ticket queries additionally constrain `customerId` to the authenticated user's ID.
- Ticket updates use a scoped `updateMany` query after the scoped ticket lookup.
- Message creation first resolves the ticket through the same scoped ticket lookup. Customers cannot create internal notes.
- Attachment upload first resolves the ticket through the scoped lookup. Attachment download filters through the related ticket's organisation and, for customers, customer ID.
- Staff listing is restricted to the authenticated user's organisation.
- Assignee changes verify that the selected user is an AGENT or ADMIN in the same organisation.
- AI reply generation resolves the ticket through the scoped ticket lookup and retrieves articles using the authenticated user's `orgId`.
- Tags are created/looked up by the compound unique key `(orgId, name)` and attached only after the ticket has been scoped.
- Activity records are only returned as part of a ticket detail query after that ticket has passed the same scope check.

## Attachment controls

- One file per request, 5 MB maximum, and five attachments per ticket.
- Allowed MIME declarations: PNG, JPEG and PDF.
- File signatures are checked against the uploaded bytes; filenames are sanitised before storage.
- Downloads are authenticated, ticket-scoped and sent with `X-Content-Type-Options: nosniff` and a restrictive content security policy.

## Security tests

Automated tests in `server/tests` cover the items below, except oversized files, excess attachments, MIME mismatches and cross-tenant tag attachment.

1. Customer A cannot list or read Customer B's ticket in the same organisation.
2. A user in Organisation A cannot read or update a ticket in Organisation B.
3. A user in Organisation A cannot download an attachment belonging to Organisation B.
4. An agent cannot assign a ticket to a user from another organisation.
5. A customer cannot create an internal note or update staff-only fields.
6. A ticket tag cannot be attached to a ticket in a different organisation.
7. Invalid file signatures, MIME mismatches, oversized files and excess attachments are rejected.
8. AI retrieval never returns articles from another organisation.

## Known limitations

- Registration and user identity still use the existing single-organisation user model; users cannot belong to multiple organisations.
- The attachment data is still stored in PostgreSQL rather than object storage.
- File signature checks are useful validation, not malware scanning. Production deployments should add malware scanning and consider quarantining uploads.
- Uploaded files are held in the database until indexed (or until deleted, if indexing fails). PDF parsing runs inside the API process.
- Rate limits are held in memory, per server process.
