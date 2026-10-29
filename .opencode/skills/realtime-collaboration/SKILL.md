---
name: realtime-collaboration
description: Design and implement reliable multi-user document editing, concurrent change handling, presence, reconnection, and shared document state.
---

# Real-Time Collaboration

This project supports multiple users editing shared documents.

## Before implementation

1. Inspect the existing editor and communication architecture.
2. Determine whether it uses Yjs, another CRDT, operational transformation, or simple event broadcasting.
3. Understand how document state is persisted.
4. Identify how users join rooms and receive updates.

## Correctness requirements

- Do not assume WebSocket broadcasting alone resolves concurrent edits.
- Choose an explicit conflict-resolution strategy.
- Preserve concurrent changes without silently overwriting another user's work.
- Ensure document updates converge across connected clients.
- Handle disconnects, reconnections, duplicate messages, and stale clients.
- Authenticate connections and authorise access to each document.
- Validate incoming events on the server.
- Avoid trusting client-supplied document permissions.
- Define how updates are persisted and recovered.
- Keep presence information separate from durable document content when appropriate.

## Testing

Test simultaneous insertions, edits, deletions, network interruptions, reconnections, and unauthorised room access.

Do not introduce a new collaboration library without inspecting the current implementation and explaining the trade-offs.
