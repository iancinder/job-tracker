// Holds the profile and relays messages between a page's frames.
// The profile stays in this browser: nothing here makes a network request.

const openOptions = () => chrome.runtime.openOptionsPage();
// On an application page the toolbar icon brings the panel back or starts filling; anywhere else it opens settings.
chrome.action.onClicked.addListener(async (tab) => {
  const taken = await chrome.tabs.sendMessage(tab.id, { type: "toolbar" }).catch(() => false);
  if (!taken) openOptions();
});
// Pages that are already open keep a copy of the profile, so tell them when it changes.
chrome.storage.onChanged.addListener(async (changes) => {
  if (!changes.profile) return;
  for (const tab of await chrome.tabs.query({})) chrome.tabs.sendMessage(tab.id, { type: "profile-changed" }).catch(() => null);
});
chrome.runtime.onInstalled.addListener(({ reason }) => { if (reason === "install") openOptions(); });
// Only the extension's own pages may read storage; content scripts ask for the profile when they fill.
chrome.storage.local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });

// A profile edited by hand or cut short can lack parts the rest relies on. Null means it cannot be used at all.
function usable(p) {
  const object = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : {};
  const list = (v) => Array.isArray(v) ? v.filter(Boolean) : [];
  if (!object(p).person || !Object.keys(object(p.person)).length) return null;
  const entries = (v) => list(v).filter((e) => typeof e === "object").map((e) => ({ ...e, bullets: list(e.bullets) }));
  return { ...p, answers: object(p.answers), saved: object(p.saved), experience: entries(p.experience), education: entries(p.education), skills: list(p.skills).map(String), resumeText: String(p.resumeText || "") };
}

// A site is named by where the message came from, never by what the message says.
const hostOf = (sender) => { try { return new URL(sender.url).hostname; } catch { return ""; } };
// Anyone can put a form on these hosts, so agreeing to one form there says nothing about the next.
const SHARED = /^(docs|sites)\.google\.com$|^forms\.(office\.com|cloud\.microsoft)$|(^|\.)(jotform\.com|airtable\.com|typeform\.com|tally\.so|cognitoforms\.com|surveymonkey\.com|smartsheet\.com|notion\.(so|site)|codepen\.io|cdpn\.io)$/;

async function handle(msg, sender) {
  const tab = sender.tab?.id;
  switch (msg.type) {
    case "settings": {
      const { profile, sites = {}, paused = false } = await chrome.storage.local.get(["profile", "sites", "paused"]);
      const host = hostOf(sender);
      return { ready: Boolean(usable(profile)), auto: sites[host] === true && !SHARED.test(host), off: sites[host] === false, once: SHARED.test(host), paused };
    }
    case "profile":
      return usable((await chrome.storage.local.get("profile")).profile);
    case "site": { // true: fill without asking; false: stay off
      const { sites = {} } = await chrome.storage.local.get("sites");
      const host = hostOf(sender);
      if (!host || msg.on && SHARED.test(host)) return false;
      sites[host] = Boolean(msg.on);
      await chrome.storage.local.set({ sites });
      return true;
    }
    case "ui": // where the panel sits, and whether it is minimized
      if (msg.set) await chrome.storage.local.set({ ui: msg.set });
      return (await chrome.storage.local.get("ui")).ui || {};
    case "remember": {
      const { profile } = await chrome.storage.local.get("profile");
      if (!profile) return 0;
      profile.saved = { ...profile.saved, ...msg.answers };
      await chrome.storage.local.set({ profile });
      return Object.keys(msg.answers).length;
    }
    case "options":
      openOptions();
      return true;
    case "status": // from the frame that holds the form, to the panel in the top frame
      return chrome.tabs.sendMessage(tab, { ...msg, frameId: sender.frameId }, { frameId: 0 }).catch(() => null);
    case "next": // the shortcut, pressed inside a frame
      return chrome.tabs.sendMessage(tab, { type: "next" }, { frameId: 0 }).catch(() => null);
    case "command": // from the panel, to the frame that holds the form
      if (sender.frameId !== 0) return null;
      return chrome.tabs.sendMessage(tab, msg, { frameId: msg.frameId }).catch(() => null);
  }
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  handle(msg, sender).then(reply, () => reply(null));
  return true;
});
