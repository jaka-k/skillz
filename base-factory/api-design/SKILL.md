---
name: api-design
description: How I design REST endpoints. Read before adding or changing an HTTP endpoint.
---

# API design

Follow RFC 9110 (HTTP Semantics), RFC 9111 (HTTP Caching) and RFC 9457 (Problem Details). Send the right data over the right medium.

## Where data goes

- **Path:** which resource. Plural nouns, ids as segments: `/orders/{id}/items`. No verbs in the path.
- **Query:** how to filter, sort and page a collection. A query never changes state.
- **Headers:** metadata about the message: auth (the cookie), content type, caching, conditional requests, idempotency keys, request ids.
- **Body:** the representation itself. No metadata in the body, no data in headers.

## Verbs

- **GET** and **HEAD** read. They are safe: no state changes.
- **POST** creates a resource in a collection, or runs an action no other verb fits. A create returns `201 Created` with a `Location` header.
- **PUT** replaces the whole resource at a known URL. Idempotent.
- **PATCH** changes part of a resource.
- **DELETE** removes a resource. Idempotent: deleting twice leaves the same state.
- A POST that must not run twice takes an `Idempotency-Key` header.

## Status codes

- Use the most specific code RFC 9110 defines: `204` when there is no body, `409` for a conflict with the current state, `422` for input that parses but breaks a rule.

## Caching and concurrency

- Per-user responses get `Cache-Control: private` or `no-store`. Shared responses get a `max-age`, and `Vary` on every header that changes the response.
- Responses carry an `ETag`. An update sends `If-Match`, and a stale one gets `412 Precondition Failed`. A GET with `If-None-Match` gets `304 Not Modified` when nothing changed.

## Errors

- Errors are `application/problem+json` with `type`, `title`, `status` and `detail`. The five-digit code from `design-principles` goes in a `code` field, and `status` is its first three digits.
