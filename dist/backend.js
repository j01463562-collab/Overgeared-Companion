// lumi/shared/backend.js
var kept = /* @__PURE__ */ new Map(), waiting = /* @__PURE__ */ new Map(), nr = 0, key = (u, c) => `${u || ""}|${c}`, file = (c) => `chats/${String(c).replace(/[^A-Za-z0-9_-]/g, "_")}.json`;
spindle.onFrontendMessage(async (m, user, session) => {
  let answer = (o) => spindle.sendToFrontend({ t: "answer", id: m.id, ...o }, user, session ? { frontendSessionId: session } : void 0);
  try {
    if (m?.t === "notes")
      kept.delete(key(user, m.chat)), kept.set(key(user, m.chat), m.notes || []), kept.size > 200 && kept.delete(kept.keys().next().value), m.req && (waiting.get(m.req)?.(m.notes || [], m.stop), waiting.delete(m.req));
    else if (m?.t === "meta.get") answer({ data: await spindle.userStorage.getJson(file(m.chat), { fallback: null, userId: user }) });
    else if (m?.t === "meta.set")
      await spindle.userStorage.setJson(file(m.chat), m.data, { userId: user }), answer({ ok: !0 });
    else if (m?.t === "append") {
      let r = await spindle.chat.appendMessage(m.chat, m.message);
      answer({ message: r?.id });
    } else if (m?.t === "busy")
      working.get(m.req)?.(), working.delete(m.req);
    else if (m?.t === "generate") {
      let r = await spindle.generate.quiet({ messages: m.messages, ...m.parameters ? { parameters: m.parameters } : {}, ...m.connection ? { connection_id: m.connection } : {}, userId: user });
      answer({ text: r.content || "" });
    }
  } catch (e) {
    m?.id ? answer({ error: String(e?.message || e) }) : spindle.log.warn(String(e));
  }
});
var fresh = /* @__PURE__ */ new Map(), working = /* @__PURE__ */ new Map();
function notesFor(user, chat, type, session, gate) {
  let k = key(user, chat), had = fresh.get(k);
  if (!gate && had && Date.now() - had.at < 4e3) return had.p;
  let p = new Promise((ok) => {
    let req = `r${++nr}`, giveUp = () => {
      waiting.delete(req), working.delete(req), ok(kept.get(k) || []);
    }, t = setTimeout(giveUp, 3500);
    gate && working.set(req, () => {
      clearTimeout(t), t = setTimeout(giveUp, 11e4);
    }), waiting.set(req, (v, stop) => {
      clearTimeout(t), working.delete(req), ok(stop ? Object.assign([...v], { stop }) : v);
    }), spindle.sendToFrontend({ t: "want", req, chat, type, gate: !!gate }, user, session ? { frontendSessionId: session } : void 0);
  });
  return fresh.set(k, { at: Date.now(), p }), fresh.size > 200 && fresh.delete(fresh.keys().next().value), p;
}
var ROLE = ["system", "user", "assistant"];
spindle.registerInterceptor(async (messages, c) => {
  if (!c?.chatId) return messages;
  let notes = (await notesFor(c.userId, c.chatId, c.generationType, c.frontendSessionId)).filter((n) => n.value && [0, 1, 2].includes(n.position));
  if (fresh.delete(key(c.userId, c.chatId)), !notes.length) return messages;
  let out = [...messages], added = /* @__PURE__ */ new Set(), chatAt = () => out.map((m, i) => m.__isChatHistory ? i : -1).filter((i) => i >= 0);
  for (let n of notes) {
    let m = { role: ROLE[n.role] || "system", content: n.value };
    if (added.add(m), n.position === 2) {
      out.unshift(m);
      continue;
    }
    let H = chatAt();
    if (!H.length) {
      out.push(m);
      continue;
    }
    if (n.position === 0) {
      out.splice(H[0], 0, m);
      continue;
    }
    n.depth ? out.splice(H[Math.max(0, H.length - n.depth)], 0, m) : out.splice(H[H.length - 1] + 1, 0, m);
  }
  let breakdown = [];
  return out.forEach((m, i) => {
    added.has(m) && breakdown.push({ messageIndex: i, name: "Overgeared Companion" });
  }), { messages: out, breakdown };
}, 90);
var RX = /^\/([\s\S]+)\/([a-z]*)$/;
function hit(k, text, e) {
  if (k = String(k || "").trim(), !k) return !1;
  let m = k.match(RX), i = e.case_sensitive ? "" : "i";
  try {
    if (m) return new RegExp(m[1], m[2].replace(/[gy]/g, "")).test(text);
    if (e.use_regex) return new RegExp(k, i).test(text);
    let q = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(e.match_whole_words ? `(?<![\\p{L}\\p{N}_])${q}(?![\\p{L}\\p{N}_])` : q, `u${i}`).test(text);
  } catch {
    return !1;
  }
}
spindle.registerWorldInfoInterceptor(async (c) => {
  if (c.purpose === "query") return;
  let scan = (await notesFor(c.userId, c.chatId, "normal", c.frontendSessionId)).filter((n) => n.scan && n.value).map((n) => n.value).join(`
`);
  if (!scan) return;
  let depth = c.activationSettings?.globalScanDepth ?? c.messages.length, forced = [], tail = /* @__PURE__ */ new Map(), talk = (n) => (tail.has(n) || tail.set(n, n > 0 ? c.messages.slice(-n).map((m) => m.content).join(`
`) : ""), tail.get(n));
  for (let e of c.entries) {
    if (e.disabled || e.constant || e.delay_until_recursion || !(e.key || []).some((k) => hit(k, scan, e)) || e.use_probability && e.probability < 100 && Math.random() * 100 >= e.probability) continue;
    let second = (e.keysecondary || []).filter(Boolean);
    if (e.selective && second.length) {
      let text = `${scan}
${talk(e.scan_depth ?? depth)}`, h = second.map((k) => hit(k, text, e)), any = h.some(Boolean), all = h.every(Boolean);
      if (![all, !any, any, !all][e.selective_logic ?? 2]) continue;
    }
    forced.push(e.id);
  }
  return forced.length ? { forced } : void 0;
}, 90);
