// Turns the record's events into what is true now.

/**
 * @typedef {object} Message
 * @property {string} id
 * @property {string} text       Exactly what the user sent.
 * @property {"chat"|"note"|"agent"} from
 * @property {string|null} session
 * @property {boolean} mid       It arrived while the agent was working.
 * @property {boolean} sort      The agent must list the requests in it.
 * @property {boolean} sorted
 * @property {number} at
 *
 * @typedef {object} End
 * @property {string} id
 * @property {string} msg
 * @property {string} text
 * @property {"open"|"done"|"skipped"|"waiting"} state
 * @property {string} [note]     The proof, the reason, or the question.
 */

export function reduce(events) {
  /** @type {Map<string, Message>} */
  const messages = new Map();
  /** @type {Map<string, End>} */
  const ends = new Map();
  const sessions = new Map();
  const session = (id) => {
    if (!sessions.has(id)) sessions.set(id, { id, working: false, since: 0, idleAt: 0, told: new Set(), blocks: 0, signature: "", blockedAt: 0 });
    return sessions.get(id);
  };

  for (const e of events) {
    switch (e.t) {
      case "message":
        messages.set(e.id, { ...e, session: e.session ?? null, sorted: false });
        break;
      case "claim":
        if (messages.has(e.msg)) messages.get(e.msg).session = e.session;
        break;
      case "end": {
        ends.set(e.id, { ...e, state: "open" });
        const m = messages.get(e.msg);
        if (m) m.sorted = true;
        break;
      }
      case "none":
        if (messages.has(e.msg)) messages.get(e.msg).sorted = true;
        break;
      case "close":
        if (ends.has(e.id)) Object.assign(ends.get(e.id), { state: e.state, note: e.note, proof: e.proof, closedAt: e.at });
        break;
      case "told":
        session(e.session).told.add(e.msg);
        break;
      case "turn": {
        const s = session(e.session);
        s.working = e.working;
        s.since = e.at;
        if (!e.working) s.idleAt = e.at;
        if (e.fresh) Object.assign(s, { blocks: 0, signature: "", blockedAt: 0 });
        break;
      }
      case "block":
        Object.assign(session(e.session), { blocks: e.blocks, tries: e.tries, signature: e.signature, blockedAt: e.at });
        break;
    }
  }

  return {
    events,
    messages,
    ends,
    sessions,
    session,
    endsOf: (msg) => [...ends.values()].filter((e) => e.msg === msg),
    open: (sessionId) =>
      [...ends.values()].filter((e) => e.state === "open" && (sessionId === undefined || messages.get(e.msg)?.session === sessionId)),
    unsorted: (sessionId) =>
      [...messages.values()].filter((m) => m.sort && !m.sorted && (sessionId === undefined || m.session === sessionId)),
    /** Notes no agent has picked up yet. */
    unclaimed: () => [...messages.values()].filter((m) => m.from === "note" && !m.session),
  };
}
