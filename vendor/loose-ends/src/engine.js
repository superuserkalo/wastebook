// What happens at the three moments every agent has in common: a message
// arrives, a tool finishes, and the agent is about to stop.
//
// Nothing here knows about a particular agent. An adapter calls `prompt`,
// `tool` and `stop`, and passes on the text it gets back. Agents differ in when
// they accept extra text, so anything unsaid is kept and returned at the next
// moment the agent can hear it.

import { Store, newId } from "./store.js";
import { reduce } from "./state.js";

const STALE_TURN = 6 * 60 * 60 * 1000;
const SAME_EVENT = 3000;

/** Text that agents and this tool send through the prompt hook, which no person typed. */
const NOT_FROM_A_PERSON = /^\s*(<(task-notification|system-reminder|agent-message|local-command|command-name|bash-)|\[(loose-ends|wastebook)\])/;

export function words(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** A short message sent to an idle agent is hard to lose, so it needs no list. */
export function needsSorting(text, mid) {
  return mid || words(text) >= 15 || /\n\s*([-*•]|\d+[.)])\s/.test("\n" + text);
}

export class Engine {
  constructor(profile, cwd) {
    this.profile = profile;
    this.store = new Store(cwd, profile.folder);
  }

  state() {
    return reduce(this.store.read());
  }

  /**
   * The user sent a message.
   * @param {{session: string, agent: string, text: string, mid?: boolean, canHear?: boolean}} input
   *   `mid` is set when the agent says whether it was working. `canHear` is false
   *   when the agent takes no extra text at this moment.
   * @returns {string|null} Text for the agent.
   */
  prompt({ session, agent, text, mid, canHear = true }) {
    if (!text?.trim() || NOT_FROM_A_PERSON.test(text) || /^\/\S+\s*$/.test(text.trim())) return null;
    return this.store.locked(() => {
      const state = this.state();
      const s = state.session(session);
      // Some agents also run the hooks of another agent, so one message can arrive twice.
      const twice = [...state.messages.values()].some(
        (m) => m.session === session && m.text === text && Date.now() - m.at < SAME_EVENT,
      );
      if (twice) return null;

      const wasWorking = mid ?? (s.working && Date.now() - s.since < STALE_TURN);
      const id = newId((x) => state.messages.has(x));
      const message = { t: "message", id, session, agent, from: "chat", text, mid: wasWorking, sort: needsSorting(text, wasWorking) };
      this.store.append(message, { t: "turn", session, working: true, fresh: !wasWorking });
      return canHear ? this.#pending(session) : null;
    });
  }

  /** A tool finished. Returns anything the agent has not been told yet. */
  tool({ session }) {
    // Runs after every tool call, so leave without taking the lock when there is nothing to say.
    const state = this.state();
    if (!this.#untold(state, session).length && !state.unclaimed().length) return null;
    return this.store.locked(() => this.#pending(session));
  }

  /**
   * The agent wants to stop.
   * @returns {{keepGoing: string|null, notice: string|null}}
   *   `keepGoing` is what is left to do. `notice` is a line for the user.
   */
  stop({ session }) {
    return this.store.locked(() => {
      const news = this.#pending(session);
      const state = this.state();
      const s = state.session(session);
      const open = state.open(session);
      const unsorted = state.unsorted(session);
      const extra = this.profile.holdFor?.({ state, session, store: this.store }) ?? [];
      if (!news && !open.length && !unsorted.length && !extra.length) {
        if (s.working) this.store.append({ t: "turn", session, working: false });
        return { keepGoing: null, notice: this.profile.say.finished?.({ state, session }) ?? null };
      }

      const signature = JSON.stringify([open.map((e) => e.id), unsorted.map((m) => m.id), extra]);
      const reason = this.profile.say.keepGoing({ open, unsorted, extra, news });
      const same = signature === s.signature;
      if (same && Date.now() - s.blockedAt < SAME_EVENT / 2) return { keepGoing: reason, notice: null };

      // Ask again only while it helps: twice for the same list, eight times in a turn.
      const tries = same && !news ? (s.tries ?? 0) + 1 : 1;
      const blocks = s.blocks + 1;
      if (tries > 2 || blocks > 8) {
        this.store.append({ t: "turn", session, working: false });
        return { keepGoing: null, notice: this.profile.say.leftOpen({ open, unsorted, extra }) };
      }
      this.store.append({ t: "block", session, blocks, tries, signature });
      return { keepGoing: reason, notice: null };
    });
  }

  /** Save a thought for whichever agent works here next. */
  note(text) {
    return this.store.locked(() => {
      const state = this.state();
      const id = newId((x) => state.messages.has(x));
      this.store.append({ t: "message", id, session: null, from: "note", text, mid: true, sort: true });
      const working = [...state.sessions.values()].some((s) => s.working && Date.now() - s.since < STALE_TURN);
      return { id, working };
    });
  }

  #untold(state, session) {
    const told = state.session(session).told;
    return [...state.messages.values()].filter((m) => m.session === session && m.sort && !m.sorted && !told.has(m.id));
  }

  /** Everything this session has not heard yet, marked as heard. Call it with the lock held. */
  #pending(session) {
    let state = this.state();
    const notes = state.unclaimed();
    if (notes.length) {
      this.store.append(...notes.map((m) => ({ t: "claim", msg: m.id, session })));
      state = this.state();
    }
    const untold = this.#untold(state, session);
    if (!untold.length) return null;
    this.store.append(...untold.map((m) => ({ t: "told", session, msg: m.id })));
    const fresh = new Set(untold.map((m) => m.id));
    const earlier = state.open(session).filter((e) => !fresh.has(e.msg));
    return this.profile.say.arrived({ messages: untold, earlier });
  }

  // What the agent calls from its shell.

  /** List the requests in a message. */
  add(msg, texts) {
    return this.store.locked(() => {
      const state = this.state();
      let message = state.messages.get(msg);
      if (!message) throw new UserError(`There is no message "${msg}".`);
      const count = state.endsOf(msg).length;
      const ends = texts.map((text, i) => ({ t: "end", id: `${msg}.${count + i + 1}`, msg, text: text.trim() }));
      this.store.append(...ends);
      return ends;
    });
  }

  /** For agents without hooks: save a message and its requests in one step. */
  addLoose(texts) {
    const id = this.store.locked(() => {
      const state = this.state();
      const id = newId((x) => state.messages.has(x));
      this.store.append({ t: "message", id, session: null, from: "agent", text: texts.join("\n"), mid: false, sort: false });
      return id;
    });
    return this.add(id, texts);
  }

  none(msg) {
    if (!this.state().messages.has(msg)) throw new UserError(`There is no message "${msg}".`);
    this.store.append({ t: "none", msg });
  }

  close(id, state, note, proof) {
    const end = this.state().ends.get(id);
    if (!end) throw new UserError(`There is no request "${id}". Run "${this.profile.name} list" to see them.`);
    this.store.append({ t: "close", id, state, note, ...(proof && { proof }) });
    return end;
  }
}

/** An error whose message is meant for the person or agent who ran the command. */
export class UserError extends Error {}
