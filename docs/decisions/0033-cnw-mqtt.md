# 0033: Neighbourhood Watch publishes to Home Assistant over MQTT (O56, feature 7)

Status: accepted, 29 Nov 2026 (delegated by the owner: "keep going and build out all the backlog").

## Context

The owner, 25 Nov: "An optional MQTT publisher for Home Assistant: counts and states only (how many need you, per
computer online or not), never names; nothing can be approved or started over MQTT."

## Decision

- **Publish only** (`apps/cnw/src/mqtt.ts`): MQTT 3.1.1, QoS 0, retained (Home Assistant sees the last state when it
  starts), CONNECT, PUBLISH and DISCONNECT. It subscribes to nothing, so nothing can come back. Written here rather than
  with a client library (no new dependency), since publishing needs only those three packets; a broker that refuses the
  connection (bad user or password) or is not a broker is reported, and nothing is published before it accepts.
- **What is published**, under a topic prefix (codehouse unless set): `waiting` (requests waiting), `working`
  (sessions working), `online` (computers connected), and `computer/<id>/online` ON or OFF for each paired computer,
  by its random id; never a name, project or command. An id that is not plain letters, digits, dashes and underscores is
  left out, so no topic can be shaped by it.
- **When**: after CNW's 15-second look, only when something changed.
- **Where**: a broker an owner or admin names on the Server page (host, port, TLS on by default, prefix, user, password).
  Like a channel it never points into CNW's own network, by the address typed or by what its name resolves to. The
  password is sealed and never sent back. Set, switched off and tested from the page, recorded.

## Consequences

- Threat model T178. Tests: `apps/cnw/test/mqtt.test.ts` (the packets, the broker checked, counts and states only, a
  real exchange with a stand-in broker including a refusal, CNW publishing on a change only, the password sealed, an
  owner and not a viewer). Seven breaks, all caught.
