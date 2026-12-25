// Makes sure SillyTavern lets the world through: the card's lorebook is there, its windows may be drawn, nothing is cut off.
// What belongs to this card alone is done by itself. What would change every other chat too is changed by one tap, and can be taken back.
const $id = (s) => document.querySelector(s);
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
/** Sets a control the way a hand would, so that SillyTavern hears it. */
function put(sel, v) {
  const e = $id(sel); if (!e) return false; if (e.type === 'checkbox') e.checked = !!v; else e.value = String(v);
  const $ = globalThis.jQuery; if ($) $(e).trigger('input'); else e.dispatchEvent(new Event('input', { bubbles: true })); return true;
}
const kilo = (n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
/** The lorebook takes 9,000 to 17,000 tokens a turn; twice that keeps a crowded scene whole. */
export const NEED = { book: 34000, reply: 2500, replyMin: 1200, context: 250000, contextMin: 100000 };
const CARDPARTS = ['main', 'worldInfoBefore', 'charDescription', 'charPersonality', 'scenario', 'worldInfoAfter', 'chatHistory', 'jailbreak'];

export function read(c) {
  const chat = c?.mainApi === 'openai', oai = c?.chatCompletionSettings || {}, ch = c?.characters?.[c?.characterId], slider = chat ? '#openai_max_context' : '#max_context';
  return {
    chat, ch, book: ch?.data?.character_book, world: ch?.data?.extensions?.world || '', names: c?.getWorldInfoNames?.() || null, allowed: c?.extensionSettings?.character_allowed_regex, noRegex: (c?.extensionSettings?.disabledExtensions || []).some((x) => /(?:^|\/)regex$/.test(x)), scripts: ch?.data?.extensions?.regex_scripts?.length || 0,
    recursive: $id('#world_info_recursive')?.checked ?? null, steps: num($id('#world_info_max_recursion_steps')?.value), pct: num($id('#world_info_budget')?.value), cap: num($id('#world_info_budget_cap')?.value),
    context: chat ? num(oai.openai_max_context) : num(c?.maxContext), top: num($id(slider)?.max), slider, unlocked: chat ? !!oai.max_context_unlocked : null, reply: chat ? num(oai.openai_max_tokens) : num($id('#amount_gen')?.value), power: c?.powerUserSettings || {}, order: (oai.prompt_order || []).find((x) => Number(x.character_id) === 100001)?.order || null,
  };
}
/** Everything worth checking, with what it is now, what it should be, and whether it concerns this card only. */
export function check(c) {
  const s = read(c), L = [], add = (id, ok, title, now, want, own, why, fix) => L.push({ id, ok, title, now, want, own, why, fix }); if (!s.ch) return L;
  const glob = [...($id('#world_info')?.selectedOptions || [])].map((o) => o.textContent), has = (!!s.world && s.names?.includes(s.world)) || glob.includes(s.book?.name);
  if (s.book && s.names) add('book', has, "The card's lorebook", has ? 'linked' : 'not linked', 'linked', true, 'Without it nobody in Satisfy knows anything.', async () => {
    const name = s.book.name || `${s.ch.name}'s Lorebook`; if (!s.names.includes(name)) { await c.saveWorldInfo(name, c.convertCharacterBook(s.book), true); await c.updateWorldInfoList?.(); }
    await c.writeExtensionField(c.characterId, 'world', name); const e = $id('#character_world'); if (e && globalThis.jQuery) globalThis.jQuery(e).val(name);
  });
  if (s.scripts) add('regex', !s.noRegex && Array.isArray(s.allowed) && s.allowed.includes(s.ch.avatar), 'Its windows and panels', s.noRegex ? 'the Regex extension is off' : s.allowed?.includes(s.ch.avatar) ? 'allowed' : 'not allowed yet', 'allowed', true, 'Blue quest windows, panels, meters.', s.noRegex ? null : async () => { (c.extensionSettings.character_allowed_regex ??= []).push(s.ch.avatar); c.saveSettingsDebounced?.(); await c.reloadCurrentChat?.(); });
  if (s.recursive != null) add('recursive', s.recursive, 'Recursive scan', s.recursive ? 'on' : 'off', 'on', false, 'So that a name rolled by the world brings that person along.', () => put('#world_info_recursive', true));
  if (s.steps != null) add('steps', s.steps === 0 || s.steps >= 3, 'Recursion steps', String(s.steps), '0, no limit', false, 'One or two steps end before the last page is found.', () => { put('#world_info_max_recursion_steps', 0); put('#world_info_max_recursion_steps_counter', 0); });
  if (s.pct != null && s.context) {
    const room = Math.round(s.pct * s.context / 100), real = s.cap ? Math.min(s.cap, room) : room, need = Math.min(NEED.book, Math.round(s.context * 0.55)), pct = Math.min(100, Math.max(s.pct, Math.ceil(need / s.context * 100)));
    add('budget', real >= need * 0.98, 'Room for the lorebook', `${kilo(real)} tokens`, `${kilo(Math.round(pct * s.context / 100))} tokens`, false, "Too little, and the last person in the room is left out.", () => { put('#world_info_budget', pct); put('#world_info_budget_counter', pct); if (s.cap && s.cap < need) { put('#world_info_budget_cap', 0); put('#world_info_budget_cap_counter', 0); } });
  }
  if (s.context) {
    const goal = Math.min(NEED.context, s.top || NEED.context), low = s.context < NEED.contextMin; if (s.chat || s.top) add('context', !low, 'Context size', kilo(s.context), goal > s.context ? kilo(goal) : 'as much as your model reads', false, goal > s.context ? 'How much of the story the model still sees. Bigger costs more per message.' : 'This model or its slider allows no more. Play works; it forgets sooner. A model with 128k or more is better here.', goal > s.context ? () => { put(s.slider, goal); put(`${s.slider}_counter`, goal); } : null);
  }
  if (s.reply) add('reply', s.reply >= NEED.replyMin, 'Reply length', `${s.reply} tokens`, `${NEED.reply}`, false, 'Below that the header or the end of the scene is cut off.', () => { if (s.chat) put('#openai_max_tokens', NEED.reply); else { put('#amount_gen', Math.min(NEED.reply, num($id('#amount_gen')?.max) || NEED.reply)); put('#amount_gen_counter', Math.min(NEED.reply, num($id('#amount_gen')?.max) || NEED.reply)); } });
  const pp = s.power; if ('prefer_character_prompt' in pp || 'prefer_character_jailbreak' in pp) add('prefer', pp.prefer_character_prompt !== false && pp.prefer_character_jailbreak !== false, "The card's own instructions", pp.prefer_character_prompt === false || pp.prefer_character_jailbreak === false ? 'ignored' : 'used', 'used', false, 'Prefer Char. Prompt and Prefer Char. Instructions.', () => { put('#prefer_character_prompt', true); put('#prefer_character_jailbreak', true); pp.prefer_character_prompt = pp.prefer_character_jailbreak = true; });
  if (s.chat && s.order) { const off = s.order.filter((o) => CARDPARTS.includes(o.identifier) && !o.enabled); add('order', !off.length, 'Parts of the prompt', off.length ? `${off.length} switched off` : 'all on', 'all on', false, 'World info, description, scenario and chat history in the prompt manager.', () => { for (const o of off) o.enabled = true; }); }
  return L;
}
const now = () => ({ recursive: $id('#world_info_recursive')?.checked, steps: $id('#world_info_max_recursion_steps')?.value, pct: $id('#world_info_budget')?.value, cap: $id('#world_info_budget_cap')?.value, octx: $id('#openai_max_context')?.value, omax: $id('#openai_max_tokens')?.value, ctx: $id('#max_context')?.value, gen: $id('#amount_gen')?.value });
/** One tap. Returns what it changed and a note that undo() can read. */
export async function fixAll(c, only = null) {
  const before = now(), done = [], failed = [];
  for (const i of ['context', 'recursive', 'steps', 'budget', 'reply', 'prefer', 'order', 'book', 'regex']) {              // the room for the lorebook depends on the context, so that goes first
    const x = check(c).find((q) => q.id === i); if (!x || x.ok || !x.fix || (only && !only(x))) continue;
    try { await x.fix(); done.push(x.title); } catch (e) { failed.push(x.title); console.warn('Overgeared Companion:', x.id, e); }
  }
  c.saveSettingsDebounced?.(); return { done, failed, before: done.length ? before : null };
}
export function undo(c, b) {
  if (!b) return; const P = [['#world_info_recursive', b.recursive], ['#world_info_max_recursion_steps', b.steps], ['#world_info_budget', b.pct], ['#world_info_budget_cap', b.cap], ['#openai_max_context', b.octx], ['#openai_max_tokens', b.omax], ['#max_context', b.ctx], ['#amount_gen', b.gen]];
  for (const [s, v] of P) if (v !== undefined) { put(s, v); put(`${s}_counter`, v); } c.saveSettingsDebounced?.();
}
/** Is SillyTavern itself asking something right now? Then we wait. */
export const asking = () => !!document.querySelector('dialog[open], .popup:not([closing]) .popup-button-ok:focus');

// ------------------------------------------------------------------ after each reply: did everybody in the scene come whole?
const PAGE = /^\[(?:DOSSIER [SABC]|ORIGINAL|TOWNSFOLK|WALK-ON)\] (.+?)(?: — .*)?$/;
export function readActivated(entries) {
  const L = [...(entries || [])], people = new Set(); let size = 0; for (const e of L) { size += String(e.content || '').length; const m = String(e.comment || '').match(PAGE); if (m) people.add(m[1]); }
  return { pages: L.length, tokens: Math.round(size / 4.1), people };
}
