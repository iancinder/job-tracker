// Turns a question's wording into an answer from the profile. No page access here, so Node can test it.
//
// answerFor(label, profile, field) returns one of
//   { key, text }                 something to type; also used to find a matching choice
//   { key, yes }                  a yes or no
//   { key, prefer: [regex...] }   a choice, best match first
//   { ask: "why" }                the profile does not hold it, so the person must answer
//   { skip: true }                a follow-up that does not apply ("If other, please specify")
// `check: true` marks an answer that is an interpretation the person should look at.
(function (root) {
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  const clean = (s) => String(s ?? "").replace(/[\u200b\u00a0\s]+/g, " ").trim();
  const norm = (s) => clean(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[*✱]\s*required\b/g, " ").replace(/[*✱]/g, "").replace(/\((required|optional)\)/g, "")
    .replace(/\s+/g, " ").replace(/[\s:]+$/, "").trim();
  const letters = (s) => norm(s).replace(/[^a-z0-9+#]+/g, " ").trim();
  const known = (v) => v !== null && v !== undefined && v !== "";
  const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const CITIZEN = /\b(u\.?\s?s\.?a?|united states|american)( of america)?\.?(?![a-z])[^.;]{0,25}\bcitizen|\bcitizen(ship)? (of|in) (the )?(u\.?\s?s|united states)/i;
  const US = /\bu\.?\s?s\.?a?\b|united states|america/i;
  const ELSEWHERE = /\b(canad\w*|u\.?k\.?|united kingdom|great britain|ireland|europ\w*|e\.?u\.?|germany|france|india|australia|singapore|japan|israel|new zealand|(?<!new )mexico|brazil|chile|argentina|colombia|costa rica|netherlands|belgium|austria|sweden|norway|denmark|finland|portugal|italy|romania|hungary|czech\w*|greece|turkey|ukraine|egypt|nigeria|south africa|saudi arabia|qatar|uae|dubai|pakistan|vietnam|thailand|malaysia|indonesia|philippines|poland|spain|china|hong kong|taiwan|korea|switzerland|london|toronto|vancouver|montreal|paris|berlin|munich|zurich|amsterdam|lisbon|madrid|barcelona|milan|warsaw|krakow|stockholm|dublin|tel aviv|bangalore|bengaluru|hyderabad|sydney|tokyo|seoul|abroad)\b/i;
  const NOT_CITIZEN = /\bnot a\b|\bnon[- ]?(u\.?s|citizen)|dual|neither/i;

  // Guards for yes and no answers. The profile's fact is about this person, now, stated positively, so anything else is asked.
  const NEGATED = /\b(not|never|unable|unwilling|ineligible|unauthori[sz]ed|cannot|prevent\w*|prohibit\w*|object to|decline to|opt(ing)?[- ]out|non-?\s?(u\.?\s?s|citizen|resident)\w*)\b|n't\b/;
  const SOMEONE_ELSE = /\b(spouses?|parents?|guardians?|relatives?|related to|family|familial|household|dependents?|caregiver|friends?|anyone|anybody|someone|somebody|your (current |previous )?employer|do you know)\b/;
  const EITHER_WAY = /^(sponsorship|authorized|authorizedNoSponsor|citizen|over18|previousEmployee|relocate|onsite|sms|veteran|disability|hispanic|student)$/;
  // Dates and lengths a plain "can work on site" or "will relocate" does not promise.
  const PERIOD = /\b(january|february|march|april|june|july|august|september|october|november|december|jan|feb|sept?|oct|nov|dec|spring|fall|autumn|winter|semesters?|quarter|academic|school year|q[1-4]|months?|year-round)\b|\bmay \d|(-|–|\bto|through|and|between) may\b|\b(1[3-9]|[2-9]\d)[- ]?(\+ )?(consecutive )?weeks/;
  const EXTRA = /\b(4[1-9]|[5-9]\d)\+? ?(hours|hrs)|\b(nights?|weekends?|overnight|overtime|shifts?|travel\w*|lift(ing)?|ladders?|physical\w*|part-?time|licen[cs]e|drug|background check)\b/;

  // The question itself, without the background before it or an "(if not already local)" aside.
  function asked(q) {
    const parts = q.split(/(?<=[a-z0-9)]{2}[.!:])\s+|(?<=\?["”)]?)\s+/);
    const last = parts.filter((x) => /\?["”)]?$/.test(x)).pop() || parts.filter((x) => /\b(please|must) (confirm|indicate|select|state|choose|answer|mark)\b/.test(x)).pop() || q;
    return last.replace(/\([^)]*\)?/g, " ").replace(/\b(including|such as)?,? ?but not limited to|\bwhether or not\b|\bor not\b|\bnot only\b/g, " ").replace(/\bif (you|your|not|needed|necessary|applicable|this|the)\b[^,?]*/g, " ").replace(/\s+/g, " ").trim();
  }

  // Why a yes or no from the profile would not fairly answer this wording, or "".
  function unfair(a, q, field) {
    if (!EITHER_WAY.test(a.key)) return "";
    // "Reply STOP to opt out" says how to stop texts later; it does not turn the question round.
    const s = asked(q.replace(/\b(reply|text|respond|send)\b.{0,12}\bstop\b[^.;?]*/g, " ").replace(/\byou (can|may) opt[- ]out[^.;?]*/g, " ")).replace(/\b(willing|able|open|available)( and |\/| or |, )(able|willing|open|available)\b/g, "able");
    if (SOMEONE_ELSE.test(s)) return "Asks about someone else, so please answer it";
    if (typeof a.yes !== "boolean") return "";
    if (NEGATED.test(s)) return "Worded as a negative, so please answer it";
    if (/\bexperience\b/.test(s)) return "Asks about experience, so please answer it";
    if (/\b(have|has|were|was|did)\b.{0,30}\bever\b/.test(s) && !/^(previousEmployee|veteran)$/.test(a.key)) return "Asks about the past, so please answer it";
    if (/\band (are|do|have|will|would|can) you\b|\band (also )?(able|willing|comfortable|open|available) to\b/.test(s) || (a.key !== "sponsorship" && /\bor do you have\b/.test(s)) || (/^(authorized|over18)$/.test(a.key) && EXTRA.test(s))) return "Two questions in one, so please answer it";
    if (/^(over18|previousEmployee|relocate|onsite|sms)$/.test(a.key) && (/^(when|where|which|what|how|why|who)\b|\bnumber of\b/.test(s) || /\b(list|specify|describe|provide|enter|indicate|state) (?!(if|whether|below)\b)/.test(s) && !/\?/.test(s) && !(a.key === "sms" && choice(field)))) return "Needs more than a yes or no";
    if (a.yes && field.kind && !choice(field) && field.kind !== "check" && /\bif (so|yes)\b|please (list|explain|provide|describe)/.test(q) && a.key !== "sms") return "Asks for details, so please answer it";
    return "";
  }

  const ask = (why) => ({ ask: why });
  const text = (key, value, extra) => known(value) ? { key, text: String(value), ...extra } : ask("Not in your profile yet");
  const yn = (key, value, extra) => typeof value === "boolean" ? { key, yes: value, ...extra } : ask("Not in your profile yet");

  function monthYear(iso) {
    const m = /^(\d{4})(?:-(\d{2}))?/.exec(iso || "");
    return m ? { year: m[1], month: m[2] ? Number(m[2]) : 0 } : null;
  }

  // Ways a form can offer "May 2028" as a choice.
  function dateChoices(iso) {
    const d = monthYear(iso);
    if (!d) return [];
    const out = [];
    if (d.month) {
      const name = MONTHS[d.month - 1], abbr = name.slice(0, 3), mm = String(d.month).padStart(2, "0");
      const season = d.month <= 5 ? "spring" : d.month <= 8 ? "summer" : "fall|autumn";
      const term = d.month <= 6 ? "(january|jan)\\w*\\s*(-|–|to)\\s*(may|june|jun)" : "(july|jul|august|aug)\\w*\\s*(-|–|to)\\s*(dec)\\w*";
      out.push(new RegExp(`^(${name}|${abbr}\\.?),? ${d.year}$`, "i"), new RegExp(`^0?${d.month}/${d.year}$|^${d.year}-${mm}$`),
        new RegExp(`\\b(${season})\\b.{0,14}${d.year}|${d.year}.{0,4}\\b(${season})\\b`, "i"),
        new RegExp(`${term}.{0,4}${d.year}`, "i"), new RegExp(`\\b(${name}|${abbr})\\b.{0,4}${d.year}`, "i"));
    }
    out.push(new RegExp(`^(class of )?${d.year}$`, "i"));
    return out;
  }

  // "December 2027 - August 2028", "May - Aug 2028", "2027 & later", "Before 2026".
  function coversDate(option, iso) {
    const d = monthYear(iso);
    if (!d?.month) return false;
    const at = d.year * 12 + d.month - 1;
    const names = MONTHS.map((m) => m.slice(0, 3).toLowerCase());
    const points = [...norm(option).matchAll(/(?:\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:,? ?(20\d\d))?)|\b(20\d\d)\b/g)]
      .map((m) => ({ month: m[1] ? names.indexOf(m[1]) : null, year: Number(m[2] || m[3]) || null }));
    if (!points.length || points.length > 2) return false;
    const last = points[points.length - 1];
    if (!last.year) return false;
    const from = (x) => (x.year || last.year) * 12 + (x.month ?? 0), to = (x) => (x.year || last.year) * 12 + (x.month ?? 11);
    if (points.length === 2) return from(points[0]) <= at && at <= to(last);
    if (/later|onward|beyond|\+|or after/.test(option.toLowerCase())) return at >= from(last);
    if (/^after/i.test(option)) return at > to(last);
    if (/^(before|prior)/i.test(option)) return at < from(last);
    if (/earlier|or before/i.test(option)) return at <= to(last);
    return false;
  }

  const DEGREES = {
    bachelor: [/^bachelor'?s?( degree)?( of science| \(.*\))?$/i, /^b\.?\s?s\.?(c\.?)?$|^bachelor.{0,4} of science/i, /bachelor.{0,30}(engineering|science|\bb\.?s)/i, /^(?!.*bachelor'?s? (of|in) (medicine|surgery|laws?|arts|fine|music|nursing|education|architecture|business|commerce|divinity|social|design|theology)).*(bachelor|undergrad)/i, /^b\.?\s?s\b/i],
    master: [/master/i, /^m\.?\s?s\b/i], doctor: [/doctor|ph\.?\s?d/i], associate: [/associate/i], highschool: [/high school|ged/i],
  };

  // Never stored from a page, and never filled from storage.
  const SECRET = /social security|\bssn\b|\b(date|day|year|month|place|city|country) of birth|birth|\bdob\b|passport|licen[cs]e (number|no\b|#)|driver'?s? licen|password|passcode|\bpin\b|(security|verification|one[- ]time|access) (code|question|answer)|\b(bank|routing|account|credit card|debit card|card|cvv|iban|tax(payer)?|national|government|alien|uscis) ?(id\w*|number|no\b|#|registration)|\bbank\b|mother'?s maiden|\b(itin|cvv|iban)\b/;
  // Protected details. The ones the profile covers are typed in on the settings page, where the person can see them.
  const PROTECTED = /\b(gender|sex|race|racial|ethnic\w*|hispanic|latin[oxa]|veteran|military|disab\w*|transgender|sexual|orientation|lgbt\w*|religio\w*|marital|married|pregnan\w*|medical|health|age|convict\w*|criminal|felony|arrest\w*|misdemeanor|accommodation\w*|emergency)\b/;
  // Labels that mean nothing without the question before them, so an answer from another form cannot be reused.
  const FOLLOW_UP = /^if\b|^(other|should you|(please )?(specify|explain|elaborate|provide details))\b|^(please )?(describe|(additional )?(details|comments?|notes)|dates?|name|title|relationship|reason|description|from|to|start date|end date)[^a-z]*$/;

  function current(profile) { return (profile.education || []).find((e) => e.current) || (profile.education || [])[0] || {}; }
  // "White", "White or Caucasian" and "White (Not Hispanic or Latino)", but not "White - British" or "White and Asian".
  const sameRace = (race) => new RegExp(`^(i am |i identify as )?${esc(race)}( ?(\\/|or|,|-|–) ?(caucasian|european american|european))?( american)?\\s*(\\(caucasian\\)|\\(u\\.?s\\.?a?\\.?\\)|\\(united states[^)]*\\)|[(,\\-–:]*\\s*((not|non)[- ](of )?hispanic|(a )?persons?).*)?[.*]?$`, "i");
  function lastJob(profile) {
    const jobs = (profile.experience || []).filter((e) => e.kind !== "project");
    return jobs.find((e) => e.current) || jobs[0] || {};
  }

  // Wording that makes ticking a box or typing a name a promise, a consent or a signature.
  const PROMISE = /\b(i|you) (hereby |do |also |fully |voluntarily )*(agree|acknowledge|certify|consent|confirm|understand|attest|authori[sz]e|have read|declare|affirm|swear|warrant|accept)\b|\b(and|or|to) (agree|certify|attest|affirm|swear|accept|consent)\b|\b(i|you) (give|grant) .{0,20}(permission|consent)|\b(the|our|these) terms\b|terms (and|&) conditions|terms of (service|use)|privacy (policy|notice|statement)|signature|\be-?sign\b|\bsign (here|below|this)\b|electronically sign|to sign\b|as (your |my )?acknowledg|penalty of perjury|non-disclosure|do you (agree|consent|acknowledge|certify)|\beasy apply\b/;

  function answerFor(label, profile, field = {}) {
    const found = find(label, profile, field);
    const why = found.key ? unfair(found, norm(label), field) : "";
    return why ? ask(why) : found;
  }

  function find(label, profile, field) {
    const q = norm(label), s = asked(q), p = profile.person || {}, a = profile.answers || {}, edu = current(profile);
    const isChoice = choice(field);
    const long = field.kind === "textarea";
    if (!q) return ask("I could not read this question");

    const saved = Object.hasOwn(profile.saved || {}, letters(label)) ? profile.saved[letters(label)] : null;
    if (known(saved) && !FOLLOW_UP.test(q) && !SECRET.test(q) && !PROMISE.test(q)) return { key: "saved", text: String(saved), exact: true };

    // Follow-ups that only apply after some other answer. "If selected for the internship, when ..." is not one.
    if (!/^if (you('re| are)? )?((selected|hired)( for\b|,)|(hired|offered)\b)/.test(q) && /^(if|when|should)\b.{0,160}\bnon-?u\.?s|^(if|when|should)\b.{0,60}\b(other|yes|no|neither|nor|referred|selected|answered|so|not|applicable|above|employee referral|under 18|non-?u\.?s|sponsorship|currently hold)\b/.test(q) && !/consent|text message|sms/.test(q)) return { skip: true };
    if (/^other\b/.test(q) || /^(please )?(specify|explain|elaborate)\b/.test(q) && !/\b(your|the)\b/.test(q) || /additional details|if different/.test(q)) return { skip: true };

    // The date beside a signature. The page decides when it may be filled in.
    if (/^(date signed|date of signature|signature date|today'?s date)( \(.*\))?$/.test(q)) return { key: "today", check: true };

    // Private identifiers and promises are the person's to give.
    if (/social security|\bssn\b|date of birth|birth ?date|passport|driver'?s? licen|password|bank account|mother'?s maiden/.test(q)) return ask("Private detail, so I leave it to you");
    const texts = /\bsms\b|text messag|mobile messag/.test(q);
    // A yes to texts is not a yes to calls, partners' marketing or terms bundled with them, and a phone number box is not a yes or no.
    const textsOnly = texts && !/have read|certif|terms and conditions|terms of (service|use)|privacy notice|(receive|consent|agree|contact)[^.?]{0,60}\bcalls?\b|partners|products|platform|e-?mails?,? (and|or|&) .{0,15}(sms|text)|(sms|texts?|messages?),? (and|or|&) e-?mail/.test(q)
      && /receiv|consent|agree|\bopt|contact|send|notif|updates|quick text|^(sms|text messag\w+)\b[^a-z]*$/.test(q) && !/(number|cell) (below|for|to)|best number|(able|capable) (to|of) receiv|(like|wish|want|prefer|choose) to opt[- ]out|\b(do not|don't|stop) (send|text|contact)|preferred|\bstop (receiv|get)|unsubscribe|future (job|opportunit|opening|role)|new (jobs|opening|role)|marketing|newsletter|^(mobile |cell )?phone number/.test(q);
    if (texts) return textsOnly ? yn("sms", a.sms) : ask("A promise or consent, so I leave it to you");
    if (PROMISE.test(q)) return ask("A promise or consent, so I leave it to you");

    if (/^(is there )?any(thing)? (other|else)/.test(q)) return ask("Written answer");

    // Work authorization. These come first because their wording overlaps with much else.
    const work = workAuthorization(q, a, isChoice);
    if (work) return work;

    // Voluntary questions.
    if (/transgender|sexual orientation|lgbt/.test(q)) return ask("Not in your profile yet");
    if (/^(what is your |your |please (select|identify|indicate|provide) your )?(gender|sex)( identity)?( ?\/ ?gender( identity)?)?( \(.*\))?[?.]?$|\bgender\b.{0,40}(identify|select)|(identify|describe).{0,40}\bgender\b/.test(q)) {
      return known(a.gender) ? { key: "gender", text: a.gender, prefer: /^m/i.test(a.gender) ? [/^(male|man)\b/i, /^cis\w* (male|man)/i] : [new RegExp(`^${esc(a.gender)}`, "i")] } : ask("Not in your profile yet");
    }
    if (/hispanic|latin[oxa]/.test(q) && !/race/.test(q)) {
      if (/\bwhite\b|\bblack\b|\basian\b|communit|speak|work with/.test(q)) return ask("Not in your profile yet");
      return typeof a.hispanic === "boolean" ? { key: "hispanic", yes: a.hispanic, prefer: a.hispanic ? [/^yes$/i, /^(yes\W+)?(i am )?hispanic/i] : [/^no\b/i, /^not hispanic/i] } : ask("Not in your profile yet");
    }
    if (/\brace\b|^race(?=[a-z])|\bracial\b|\bethnic/.test(q)) {
      if (!known(a.race)) return ask("Not in your profile yet");
      // One list for both: "Hispanic or Latino" there covers any race. Without that choice, it is left to the person.
      if (a.hispanic === true) return isChoice ? { key: "race", prefer: [/^(i am |i identify as )?(hispanic|latin[oxa])/i], check: true } : ask("Depends on how this form combines race and ethnicity");
      return { key: "race", text: a.race, prefer: [sameRace(a.race), ...(a.hispanic === false ? [/^(no\W+)?(i am )?(not|non)[- ](of )?hispanic/i] : [])], check: a.hispanic === null || a.hispanic === undefined };
    }
    if (/veteran|military (service|status)|(served|serving|serve) in the (u\.?s|united states|armed|military|army|navy|air force|marine|national guard|reserves|coast guard)|armed forces|served in the/.test(q) && !/served in the (role|position|capacity)/.test(q)) {
      if (typeof a.veteran !== "boolean") return ask("Not in your profile yet");
      if (/\b(branch|date|dates|how (many|long)|when|years|rank|discharged?|affect|obligations?|preference|working with)\b|(currently|actively) serving|are you an? (active|disabled|recently|member)|spouse|partner/.test(s) || /spouse|partner of/.test(q)) return ask("Your profile only says whether you are a protected veteran");
      return { key: "veteran", yes: a.veteran, check: !/protected|status/.test(q), prefer: a.veteran
        ? [/^(yes\W+)?(i am|i identify as)\b(?!.*\b(just|not|but|disabled|recently|active|medal)\b).*(protected veteran|classification)/i, /^(i am a |i identify as a )?(protected )?veteran$/i]
        : [/^(no\W+)?(i am |i'm )?not a protected veteran/i, /^(no\W+)?(i am |i'm )?not a veteran/i, /^no\b/i] };
    }
    if (q === "date" && field.disabilityForm) return typeof a.disability === "boolean" ? { key: "today", check: true } : ask("Not in your profile yet");
    if (/disabilit/.test(q)) {
      if (/accommodat|adjust|perform|assist|require|support|\bfor (people|individuals|persons)|people with|person with|working with|name of|illness|^(how|what|when)\b/.test(s)) return ask("Not the same as having a disability, so please answer it");
      if (typeof a.disability !== "boolean") return ask("Not in your profile yet");
      return { key: "disability", yes: a.disability, prefer: a.disability ? [/^yes/i] : [/^no\b/i, /do not have a disability/i] };
    }
    if (/pronoun/.test(q)) return text("pronouns", a.pronouns);

    // Eligibility and preferences. Blank in the profile until the person sets them.
    if (/\b18\b.{0,20}(years? (of age|old)|age|older)|(least|over) (the age of )?18|legal working age|\b18\+/.test(q)) return /\b(under|younger|less|below|between|not yet|until|turn|experience)\b|18 ?(-|–|to) ?\d/.test(s) ? ask("Asks about age another way, so please answer it") : yn("over18", a.over18);
    if (/clearance/.test(q)) return clearance(q, s, a, isChoice);
    if (/how('d| did) you (first |initially )?(hear|learn|find) ?(out )?(about|of|us|this|the)\b|hear about (us|this)|^(referral )?source$|where did you (first )?(hear|find|learn)/.test(q) && !yesNo(s) && !/^(have|do|did) you/.test(q) && !/learn(ed)? (to|about) (program|embedded|engineer|electr|cod)|\b(bug|experience|process|project|class|course|last|previous|and what)\b/.test(q)) return text("heardAbout", a.heardAbout);
    if ((/\b(previously|ever|currently|formerly|past|before|former|current|now|prior|never)\b.{0,60}(work|employ|intern|applied|interview|contractor)\w*.{0,30}\b(at|by|for|with|of|here)\b/.test(q) || /\b(work|employ|intern)(ed)\b.{0,30}\b(at|by|for|with|here)\b.*\b(before|previously|prior|past)\b/.test(q)) && !/relocat|on[- ]?site|commut|work (well|from|in)\b/.test(s) && !/^(please |list |current(ly)? (or|\/|employer)|most recent)/.test(q) && !/authori|eligib|years|student|industry/.test(q)) {
      if (/^if\b/.test(q) && !/\?/.test(q)) return { skip: true };
      if (/appl(y|ied)\b|interview/.test(q)) return ask("Depends on the company");
      return workedHere(q, s, a);
    }
    if (/relocat|\bmove to\b/.test(q)) return relocate(q, s, a, p);
    if (!/^i (am|can|will)\b/.test(q) && /on[- ]?site|in[- ]person|in[- ]office|(in|from|out of) (the|our) ([\w,]+ ){0,4}office|hybrid|\bcommut/.test(q) && /\b(able|willing|comfortable|open|available|can you)\b/.test(q)) return onsite(q, s, a, p);
    if (/salary|compensation|pay (rate|range|expect)|hourly rate|hourly pay|desired pay/.test(q)) return salary(q, s, a);
    if (/(available|able|earliest|ideal|preferred|desired|possible|anticipated|potential|practical).{0,30}\b(start|begin)|start date|date available|^available date$|when (can|could|would|will) you.{0,30}(start|begin)|how soon.{0,30}start/.test(q)) return startDate(q, s, a, long);

    if (!long || q.length < 60 || /graduation (date|month|year|term)|^when (do|will|are) you.{0,50}(graduat|complet|finish)/.test(q)) {
      const e = education(q, edu, field);
      if (e) return e;
      const c = contact(q, p, profile, field);
      if (c) return c;
    }
    if (/^if\b/.test(q) && !isChoice && !/\?/.test(q)) return { skip: true };
    return ask(long ? "Written answer" : "Not in your profile yet");
  }

  const yesNo = (s) => /^(please confirm )?(is|are|was|were|will|would|do|does|did|have|has|can|could|should|may)\b/.test(s);

  function clearance(q, s, a, isChoice) {
    // Holding none says nothing about being able to get one, and "none now" is not "never".
    if (/obtain|eligib|\bable\b|abilit|willing|qualif|clearable|\bever\b|previous|past|expired|denied|revoked|reason|investigation|\bdates?\b|customs|\bdiss\b|object|experience|process/.test(/clearance|obtain|eligib/.test(s) ? s : q)) return ask("Your profile only says what clearance you hold now");
    return isChoice && /^none$/i.test(a.clearance || "") ? { key: "clearance", text: "None", prefer: [/^(none|no\b|not applicable|n\/a|i do not)/i] } : text("clearance", a.clearance);
  }

  // One saved answer covers every company, so only a no to a named employer can come from it.
  function workedHere(q, s, a) {
    const body = q.replace(/\([^)]*\)?/g, " ");
    const why = ask("Depends on the company");
    if (SOMEONE_ELSE.test(body) || /connections?|competitor|clients?\b|customer|vendor|supplier|auditor|member site|does business|government|federal|military|state-owned|publicly|terminat|discharg|resign|fired|convict|disciplin|non-?compete|agreement|benefits|experience|\buniversity\b|\bstate of\b|department of|national lab|other (company|employer)|\bknow\b/.test(body)) return why;
    const work = /\b(worked|working|work|worker|employed|interned|interning)\b[^.?;]{0,60}?\b(at|by|for|here)\b(?! (an?|another|less|more|over|heights|\d|any other|any (company|employer|firm))\b)|\b(employees?|intern|co-?op|contractor|consultant|employment)\b[^.?;]{0,30}?\b(at|by|for|of|with)\b(?! (an?|another|any other|any (company|employer|firm))\b)|\bemployed with\b(?! (an?|another)\b)/;
    if (!work.test(body)) return ask("Not in your profile yet");
    return a.previousEmployee === false ? { key: "previousEmployee", yes: false, check: true, prefer: [/^i have (never|not)\b.{0,30}\b(worked|been|employed)\b/i, /^neither\b/i] } : a.previousEmployee ? why : ask("Not in your profile yet");
  }

  const atHome = (q, p) => known(p.city) && new RegExp(`\\b${esc(norm(p.city))}\\b`).test(q);

  function relocate(q, s, a, p) {
    if (/assist|housing|stipend|\bcosts?\b|\bown\b|expense|support|permanent|full-?time (role|position|offer|job|opportunity)|after graduat|international|travel/.test(q) || ELSEWHERE.test(q)) return ask("Depends on the offer");
    if (!/\b(willing\w*|able|open|prepared|available|consider\w*|interested|comfortable|can you)\b.{0,160}(relocat|move to)|^relocat(e|ion)\??$/.test(s) || /\bremote/.test(s) || PERIOD.test(q)) return ask("Depends on the offer");
    if (typeof a.relocate !== "boolean") return ask("Not in your profile yet");
    // "Do you live nearby, or would you relocate?" is still a yes for someone who lives there.
    if (!a.relocate && (atHome(q, p) || /\b(live|living|local|located|based|reside|commut\w*|within|currently|able to work|already|meet)\b/.test(s))) return ask("Depends on where you live, so please answer it");
    if (a.relocate && a.onsite === false && /on[- ]?site|in[- ]person|in[- ]office|commut/.test(q)) return ask("Two questions in one, so please answer it");
    return { key: "relocate", yes: a.relocate, prefer: a.relocate && !atHome(q, p) ? [/^(yes\b\W*)?(i('m| am| would be| will)? )?(be )?((willing|open|able) to )?relocat(e|ing|ion)\b(?!.*\b(assist|support|if|but)\w*)/i] : [] };
  }

  function onsite(q, s, a, p) {
    const here = atHome(q, p);
    if (ELSEWHERE.test(q) || PERIOD.test(q) || EXTRA.test(q) || /interview|orientation|\bfair\b|\bevents?\b|\bremote(ly)?\b|academic|prefer|minutes?\b|\bwithout\b|presentation|customer/.test(s)) return ask("Asks for more than working on site, so please answer it");
    if (/\b(are|do) you\b.{0,20}\b(local|located|live|reside|based)\b|\bliv(e|ing) (in|near|within|around)\b|^are located|\breliabl|currently able to commut/.test(s)) return ask("Depends on where you live, so please answer it");
    if (typeof a.onsite !== "boolean") return ask("Not in your profile yet");
    // Working on site somewhere else means moving there.
    const place = /\b(in|at|to|from|near|our)\b/.test(q.replace(/\bin[- ]?(the |an? |our )?(person|office)\b|\bin an? (on[- ]?site|hybrid|in-office|in-person)\b/g, " "));
    if (a.onsite && !here && (a.relocate === false && place || /commut/.test(q) && a.relocate !== true)) return ask("Depends on where you live, so please answer it");
    return yn("onsite", a.onsite, { check: place && !here });
  }

  const rateOf = (s) => /hour|\bhr\b/i.test(s) ? "hour" : /annual|year|\byr\b|\dk\b|per annum/i.test(s) ? "year" : /month|week|\bday\b|daily/i.test(s) ? "other" : "";
  function salary(q, s, a) {
    const wanted = /desire|expect|requir|target|looking for|seek|prefer|\bideal|hoping|^(base |hourly |annual )?(salary|compensation|pay|hourly rate|pay rate)( range)?$/;
    if (yesNo(s) || !wanted.test(q) || /\bcurrent(ly)?\b|previous|last|most recent|history|deferred|minimum|\bother\b|graduat|\b(eur|gbp|cad|nzd|aud|inr|chf|sgd|euros?|pounds)\b/.test(q.replace(/(this|your) current opportunity/, ""))) return ask("Your profile only holds the pay you want");
    if (!known(a.salary)) return ask("Not in your profile yet");
    const n = Number(String(a.salary).replace(/[$,\s]/g, "")), unit = rateOf(String(a.salary)) || (n ? n < 500 ? "hour" : n >= 10000 ? "year" : "" : "");
    const want = /hour/.test(q) && /annual|year/.test(q) ? "" : /hour/.test(q) ? "hour" : /annual|year/.test(q) ? "year" : "";
    if (want && unit !== want) return ask(`Asks for pay per ${want}, and your profile has it another way`);
    if (/numbers? only|numeric|no symbols/.test(q) && !n) return ask("Asks for a number only");
    return text("salary", a.salary);
  }

  function parseDay(value) {
    const v = clean(value);
    let m = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(v);
    if (m) return { y: m[1], m: +m[2], d: +m[3] || 0 };
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
    if (m) return { y: m[3], m: +m[1], d: +m[2] };
    m = /^(\d{1,2})\/(\d{4})$/.exec(v);
    if (m) return { y: m[2], m: +m[1], d: 0 };
    m = /^([a-z]{3,9})\.? (?:(\d{1,2})(?:st|nd|rd|th)?,? )?(\d{4})$/i.exec(v);
    const at = m ? MONTHS.findIndex((x) => x.slice(0, 3).toLowerCase() === m[1].slice(0, 3).toLowerCase()) : -1;
    return at >= 0 ? { y: m[3], m: at + 1, d: +m[2] || 0 } : null;
  }

  function startDate(q, s, a, long) {
    if (yesNo(s) || long && q.length > 90 || /^(describe|tell|what time)\b/.test(q)) return ask("Needs more than your start date");
    // The saved date is for the internship, not a job after graduating, and not when something else began.
    if (/full-?time (role|position|offer|job|opportunity|employ)|start full-?time|after (graduat|the internship)|upon graduat|skillbridge|employment start|program start|\b(degree|school|did|was|last|previous)\b/.test(q)) return ask("Not the start date in your profile");
    if (/\b(end|finish|return|dates|availability|duration|months|deadline)\b|notice period|semester|which term/.test(q)) return ask("Needs more than your start date");
    if (/^start date$/.test(q)) return ask("I cannot tell which start date this is");
    if (!known(a.startDate)) return ask("Not in your profile yet");
    const t = parseDay(a.startDate), two = (x) => String(x).padStart(2, "0");
    const shape = /\b(mm[/-]dd[/-]yyyy|mm[/-]dd[/-]yy|yyyy-mm-dd|dd[/-]mm[/-]yyyy|mm[/-]yyyy|yyyy-mm)\b/.exec(q)?.[1];
    if (shape && (!t || /dd/.test(shape) && !t.d)) return ask("Asks for a date in a form your profile does not have");
    const typed = shape ? shape.replace("yyyy", t.y).replace("yy", t.y.slice(2)).replace("mm", two(t.m)).replace("dd", two(t.d)) : a.startDate;
    return text("startDate", typed, { ...(!shape && t?.d ? { iso: `${t.y}-${two(t.m)}-${two(t.d)}` } : {}), prefer: t ? [new RegExp(`^(${MONTHS[t.m - 1]}|${MONTHS[t.m - 1].slice(0, 3)}\\.?),? ${t.y}$`, "i"), new RegExp(`^${MONTHS[t.m - 1]}$`, "i")] : [] });
  }

  function workAuthorization(whole, a, isChoice) {
    // Judge the question itself when it names the subject; the lines before it often say "we cannot sponsor visas".
    const own = whole.split(/(?<=[a-z0-9)]{2}[.!])\s+/).filter((x) => /\?/.test(x)).join(" ");
    const subject = /sponsor|\bvisa\b|h-?1-?b|\bcpt\b|\bopt\b|work permit|immigration|\bf-?1\b|authori[sz]|(eligib|right|able|permitted|entitled)[^?]*\bwork\b|citizen|u\.?s\.? person/;
    const q = own && subject.test(own) ? own : whole;
    const s = asked(whole);
    // "We are ITAR regulated. Will you relocate?" asks about moving.
    if (s !== whole && !subject.test(s) && /relocat|on[- ]?site|in[- ]person|commut|travel|experience|\b18\b|salary|\b(start|begin)\b|clearance/.test(s)) return null;
    const visa = /sponsor(?!ing an?\b)|\bvisa\b(?! (credit )?card)|h-?1-?b|\bcpt\b|\bopt\b(?! (in|out)\b)|\bf-?1\b|work permit|immigration/;
    const auth = /(authori[sz]ed|eligible|entitled|permitted|right to|legally (able|allowed)|legal authori\w+|proof of authori\w+|eligibility).{0,60}\bwork\b(?! with (minors|children|vulnerable))|work authori[sz]ation|work authori[sz]ed|employment eligibility|employment authori/;
    const citizen = [CITIZEN, /^citizen \((u\.?s|united states)/i];
    const elsewhere = ELSEWHERE.test(q) && !US.test(q);
    const isUS = a.usCitizen === true;

    if (/\bdual\b|other (country|countries)|another country|countries of citizenship|\bcuba\b|\biran\b|north korea/.test(q)) return ask("Asks about other countries, so please answer it");

    // Only when DACA is the question, not one example of a valid status: "eligible if you are a citizen or ... DACA".
    // Mixed with work authorization outside brackets, it is left to the person.
    if (/\bdaca\b|deferred action/.test(q.replace(/\([^)]*\)?/g, " "))) return isUS && !/citizen|permanent resident|green card|work authori|(eligible|authori[sz]ed) to work/.test(q.replace(/\([^)]*\)?/g, " ")) ? { key: "daca", yes: false } : ask("Not in your profile yet");
    if (visa.test(q) || auth.test(q)) {
      if (/verifying with|granted solely/.test(q)) return ask("Not in your profile yet");
      if (elsewhere || /(\/|\bor\b|\band\b|&|,) ?(the )?(canada|(?<!new )mexico|u\.?k\.?|europe|e\.?u\.?)(?![a-z])/.test(s)) return ask("Asks about working outside the U.S.");
      if (/accommodation|adjustment/.test(q) && !/sponsor/.test(q)) return null;
      const compound = (q.match(/\?/g) || []).length > 1 && visa.test(q) && auth.test(q) || /(authori[sz]|eligible|citizen)[^?]*\bor (do|would|will|are) you\b[^?]*(sponsor|visa)|(sponsor|visa|\bcpt\b|\bopt\b)[^?]*\bor (do|are) you\b[^?]*(citizen|authori[sz]ed)/.test(s);
      const plainNo = /(do not|don't|will not|won't|would not|not) (now |currently )?(or in the future )?(require|need)/i;
      // "If you are on a visa, will you...": only a choice that says it does not apply can answer.
      if (isUS && /^if (you|your)\b.{0,60}(foreign national|visa|f-?1|\bopt\b|\bcpt\b|non-?immigrant|work authori)/.test(q)) return isChoice ? { key: "sponsorship", prefer: [CITIZEN, /^(n\/?a|not applicable)\b/i] } : { skip: true };
      // The question points back at a rule stated earlier: "No sponsorship is offered. Can you meet this requirement?"
      if (s !== whole && /\?/.test(whole) && !subject.test(s) && !subject.test(own)) return isChoice ? { key: "sponsorship", prefer: [...(isUS ? citizen : []), ...(a.needsSponsorship === false ? [plainNo] : [])] } : ask("Refers to a rule above it, so please answer it");
      if (/^(what|which) (type|kind)/.test(q) && !isChoice) return { skip: true };
      if (/without.{0,60}(sponsor|visa|restriction)/.test(q) && !/\b(will|do|would) you\b.{0,40}(require|need)/.test(q)) {
        return typeof a.workAuthorizedUS === "boolean" && typeof a.needsSponsorship === "boolean"
          ? yn("authorizedNoSponsor", a.workAuthorizedUS && !a.needsSponsorship, { prefer: isUS ? citizen : [] }) : ask("Not in your profile yet");
      }
      if (visa.test(q) && /relocation|clearance/.test(s)) return ask("Two questions in one, so please answer it");
      if (visa.test(q) && (/\b(require|requiring|need|request|seek|sponsor\w*|based on)\b/.test(q) || /\b(f-?1|cpt|opt)\b/.test(q) && !auth.test(q))) {
        if (typeof a.needsSponsorship !== "boolean") return ask("Not in your profile yet");
        // Two questions in one box: only a choice that spells out citizenship answers both.
        if (compound) return isUS && isChoice ? { key: "sponsorship", prefer: a.needsSponsorship ? citizen : [...citizen, plainNo] } : ask("Two questions in one, so please answer it");
        return { key: "sponsorship", yes: a.needsSponsorship, prefer: a.needsSponsorship ? [] : [...(isUS ? citizen : []), plainNo, /^none\b/i] };
      }
      if (/\b(status|which|what|describe|select|classification)\b/.test(q) && !/^(are|do|can|will) you\b/.test(q)) {
        if (!isUS || /\bever\b|\bspouse/.test(s)) return ask("Not in your profile yet");
        return { key: "workStatus", text: "U.S. citizen", yes: a.workAuthorizedUS, prefer: [...citizen, /(authorized|eligible).{0,60}(any employer|without|no sponsor|no restriction|not require)/i] };
      }
      // A citizen needs no permission to work. Marked for a check, because a few forms mean "are you authorized".
      if (/^do you (need|require) (a )?(us |u\.s\. )?work (authori[sz]ation|permit|visa)\W*$/.test(q) && isUS && a.needsSponsorship === false) return yn("needsPermit", false, { check: true });
      if (!auth.test(q) || /\b(need|require|obtain)\b/.test(s) || /\b(expires?|expir\w+|temporary|restrictions?|limitations?|denied|revoked)\b/.test(s)) return isUS && isChoice ? { key: "citizen", prefer: citizen } : ask("Not in your profile yet");
      // Headed only "Work Authorization", with choices that turn out to be about sponsorship.
      const bare = /^(u\.?s\.? )?work authori[sz]ation$/.test(q) && a.needsSponsorship === false ? [/^no\b.{0,12}\b(will|do) not .{0,40}(require|need) .{0,20}sponsor/i] : [];
      return yn("authorized", a.workAuthorizedUS, { prefer: a.workAuthorizedUS ? [...(isUS ? citizen : []), ...bare, /^(yes, )?i am (legally )?authorized.{0,80}(any employer|without|not require|no sponsor|do not need)/i] : [] });
    }
    if (/clearance/.test(q) && !/are you a u\.?s\.? citizen|proof of u\.?s|indicate your citizenship/.test(q)) return null;
    if (/citizen|u\.?s\.? (person|national)|export[- ]control|\bitar\b|export (administration|regulation|law)/.test(q)) {
      if (elsewhere) return ask("Asks about citizenship outside the U.S.");
      if (!isUS) return ask("Not in your profile yet");
      if (/country of citizenship|citizenship country|(country|region|what citizenships?).{0,20}(have citizenship|do you hold)/.test(q)) return { key: "citizenCountry", text: "United States", prefer: [/^united states( of america)?( \(.*\))?$/i, /^usa?$/i] };
      if (/previously|naturali[sz]ed|\bborn\b|renounc|\bdate\b.{0,30}citizenship|citizenship.{0,20}\bdate\b|how did you|by birth|^(are you|is) (currently )?(subject|u\.?s\.? citizenship)|other than (the )?(u\b|u\.|united)/.test(s)) return ask("Not in your profile yet");
      return { key: "citizen", text: "U.S. citizen", yes: true, prefer: [...citizen, /^(yes,? ?)?(i am )?(currently )?(a )?u\.?s\.? (person|national)/i] };
    }
    return null;
  }

  function education(q, edu, field) {
    q = q.replace(/^(please )?(provide|list|enter|select|indicate|confirm|share|re-confirm|include)( us)?( with)? (your|the)( current)? /, "");
    const grad = /\bgraduat|completion date|degree date|class of|\b(when|expect\w*|anticipat\w*|date|month|year)\b.{0,60}\b(complet|finish)\w* (of )?(your|the) (\w+ ){0,3}(degree|program|studies|education)/;
    const yesNo = /^(is|are|will|do|does|did|have|has|can)\b/.test(q);
    if (/gpa|grade point|overall result/.test(q) && (yesNo || /comments|gpa scale|high school|transfer|semester|previous|\b(engineering|technical|core|sat|probation)\b|(?<!not )\bmajor\b|\b(5(\.0)?|10|100|ten|five)[- ]?(point|scale)|out of (5|10)|percentage/.test(q))) return ask("Asks for a different GPA than your profile holds");
    const others = q.replace(/select "?(not applicable|n\/a).*/, "");
    if (/\b(master'?s?|doctora\w*|ph\.?d|mba|graduate)\b.{0,12}gpa|gpa.{0,30}\b(graduate\b|doctora|master|ph\.?d)/.test(others)) {
      return !choice(field) ? { skip: true } : { key: "otherGpa", prefer: [/^(other ?\/ ?)?(not applicable|n\/a|none)/i] };
    }
    if (/\bgpa\b|grade point|overall result/.test(q) && q.length < 160 && !/above|higher|least|minimum|greater/.test(q)) return text("gpa", edu.gpa);
    if (/(master'?s|doctora|ph\.?d|high school|graduate degree)/.test(q) && grad.test(q)) return /high school/.test(q) ? ask("Not in your profile yet") : q.length < 90 && !yesNo ? { skip: true } : null;
    if (!yesNo && grad.test(q) && /\bmajor\b/.test(q) && !choice(field)) {
      const d = monthYear(edu.end);
      return known(edu.field) && d ? { key: "majorAndDate", text: `${edu.field}, ${d.month ? MONTHS[d.month - 1] + " " : ""}${d.year}`, check: true } : ask("Not in your profile yet");
    }
    const attends = /(what|which) (school|college|university).{0,30}(attend|enrol|go to)/.test(q);
    if (!attends && !yesNo && !/\b(did you )?(begin|began|started?)\b/.test(q) && grad.test(q) && /\b(date|when|year|month|expected|anticipated|what|select)\b/.test(q) && !/\b(before|after|between|by|prior)\b.{0,20}\b(20\d\d|may|june|dec)/.test(q)) {
      if (/\b(did you|last) graduat/.test(q) && !/expect|anticipat|\bor\b/.test(q)) return ask("Not in your profile yet");
      const d = monthYear(edu.end);
      if (!d) return ask("Not in your profile yet");
      const m = d.month ? MONTHS[d.month - 1] : "";
      if (/month/.test(q) && !/year/.test(q)) return text("gradMonth", m, { iso: edu.end });
      if (/year/.test(q) && !/month|date/.test(q)) return text("gradYear", d.year, { iso: edu.end, prefer: dateChoices(edu.end) });
      return { key: "gradDate", text: `${m} ${d.year}`.trim(), iso: edu.end, prefer: dateChoices(edu.end), check: Boolean(edu.endApprox) };
    }
    if (/\?$/.test(q) && /(currently|are you).{0,30}(enrolled|pursuing|a (current )?student|attending)/.test(q) && !/master|ph\.?d|graduate (student|program|degree)|freshman|sophomore|junior|senior|rising|returning|engineering|science|major|discipline|field|upper|interested|evening|second|another|\bother\b|further|additional|considering|after|co-?op|career|certif|athlete|\bloan|online|summer|associate|outside|recent graduate|part-?time|\bfair\b|\bcredit|\bat (?!an? )/.test(q) && !/\b(what|which)\b/.test(q)) {
      return yn("student", edu.current === true ? true : undefined, { check: true });
    }
    if (/^(what|which) year .{0,40}(complet|finish)\w* (your|the) (current )?(degree|studies|program)/.test(q)) return edu.end ? text("gradYear", edu.end.slice(0, 4), { iso: edu.end, prefer: dateChoices(edu.end) }) : ask("Not in your profile yet");
    if (yesNo || /internship program|\b(begin|began|started?|finish\w*)\b/.test(q)) return null;
    if (/(what|which|highest|current|level|type).{0,40}\b(degree|education|program)\b|^degree\b|\bdegree (type|level|program|pursuing|sought)|^(level of )?education( level)?$|degree.{0,12}pursu/.test(q) && !/complet|obtained|earned|achieved|attained|received|conferred|status|^when|highest level of education|^(level of )?education( level)?$|major|field|discipline/.test(q) || /pursuing.{0,30}completed/.test(q) && /degree/.test(q)) {
      if (!known(edu.level)) return ask("Not in your profile yet");
      return { key: "degree", text: edu.degree, search: ["Bachelor"], prefer: DEGREES[edu.level] || [], check: /highest/.test(q) };
    }
    if (/^(your |current |primary |intended |academic |college |what is your |what's your )*(major|field of study|discipline|area of study|course of study|concentration|degree major)\b/.test(q) || /(major|discipline).{0,14}(field of study|area of study)/.test(q) || /what (is|are) your (\w+ ){0,3}majors?/.test(q)) {
      return known(edu.field) ? { key: "major", text: edu.field, aliases: majors(edu) } : ask("Not in your profile yet");
    }
    if (/^(your |current |name of |most recent |what is your |select your |which )*(school|university|college|institution|academic institution)\b(?!.{0,40}(email|address|e-mail|city|location|organi[sz]ation|club|gpa|major|\btype\b))/.test(q) && q.length < 90 || attends) {
      if (/high school|\bever\b|\bother\b/.test(q)) return null;
      return known(edu.school) ? { key: "school", text: edu.school, aliases: edu.schoolAliases } : ask("Not in your profile yet");
    }
    return null;
  }

  // Short lists often stop at plain "Engineering".
  const majors = (e) => [...(e.fieldAliases || []), ...(/engineering/i.test(e.field) ? ["Engineering"] : [])];

  const choice = (field) => Boolean(field.kind) && !/^(text|textarea|date)$/.test(field.kind);

  function contact(q, p, profile, field) {
    q = q.replace(/\s*\((e\.?g|for example|example|ex)\b[^)]*\)?/g, "").trim(); // examples often hold a sample link
    const full = [p.firstName, p.lastName].filter(Boolean).join(" ");
    const job = lastJob(profile);
    const type = field.inputType;
    if (choice(field) && /\bstate (in which|where|that) you.{0,24}(reside|live)/.test(q) && known(p.state) || choice(field) && known(p.state) && /^which u\.?s\.? state\b.{0,40}\b(reside|live)/.test(q)) return { key: "state", text: p.state, aliases: [p.stateCode] };
    q = q.replace(/^(please )?(provide|state|list|enter|select|indicate|confirm|share|include)( us)?( with)? (your|the) /, "").replace(/^what('s| is) your /, "").replace(/\?$/, "");
    if (q.length > 140 || /https?:|pronunciation|pronounce|alternat|secondary/.test(q)) return null;
    // "Did you apply through LinkedIn?" does not want the link.
    if (/^(is|are|do|does|did|have|has|were|was|will|would)\b/.test(q) && !/\b(link|url|share|provide|list|include)\b/.test(q)) return null;
    if (/\brefer(r|ral|ence)|emergency|supervisor|manager|recruiter|parent|spouse|relative|guardian/.test(q)) return null;
    if (/linked ?in/.test(q)) return text("linkedin", p.linkedin);
    if (/git ?hub/.test(q)) return text("github", p.github);
    if (/(school|university|college|student|\.edu).{0,15}e-?mail/.test(q)) return text("schoolEmail", p.schoolEmail);
    if (/\be-?mail\b/.test(q) || type === "email") return text("email", p.email);
    if (/\b(employer|company)('s)?( contact)? (phone|mobile|telephone|address|website|url)/.test(q) && !/^(other|company|employer)/.test(q)) return null;
    if (/\b(why|like about|leav\w+|duties|responsibilit\w+|describe)\b/.test(q)) return null;
    if (/preferred full name/.test(q)) return text("fullName", full, { check: true });
    if (/preferred (last|family|sur)\s?name/.test(q)) return field.required ? text("lastName", p.lastName, { check: true }) : { skip: true };
    if (/^(other|company|employer|work|business|office|home) (phone|mobile|address|e-?mail|website|url)/.test(q) && !/^(home|other website)/.test(q)) return { skip: true };
    if (/preferred.{0,12}name|nick ?name|goes by|name you go by/.test(q)) return known(p.preferredName) ? text("preferredName", p.preferredName) : field.required ? text("preferredName", p.firstName, { check: true }) : { skip: true };
    if (/(company|employer|school|university|project|user|file|event|contact|team|account) ?name|name of/.test(q)) {
      if (/^(current |most recent |your )*(company|employer)/.test(q)) return text("employer", job.org);
      return null;
    }
    if (/(first|given|fore)\s?name\b|^first$/.test(q) && !/last/.test(q)) return text("firstName", p.firstName);
    if (/middle (name|initial)/.test(q)) return known(p.middleName) ? text("middleName", p.middleName) : { skip: true };
    if (/(last|family|sur)\s?name|^last$/.test(q) && !/first|^name/.test(q)) return text("lastName", p.lastName);
    if (/^(your |legal |full |applicant |candidate |please enter your |what is your |first (and|&) last |first, last |first name (and|&|\/) last |print )*(legal |full )*name\b/.test(q) && q.length < 60) return text("fullName", full);
    if (/phone.{0,10}(device )?type|type of phone/.test(q)) return { key: "phoneType", text: "Mobile", prefer: [/mobile|cell/i], check: true };
    if (/extension/.test(q)) return { skip: true };
    if (/(country|phone|region|dial\w*).{0,8}code/.test(q)) return { key: "phoneCode", text: "United States", aliases: ["United States of America"], prefer: [/^\W*\(?\+?1\)?\s+united states( of america)?$/i, /^united states( of america)?\b(?!.*minor).*\+?1?\b/i, /^\+?1$/] };
    if (choice(field) && /\b(phone|mobile|telephone)\b/.test(q)) return { key: "phoneCode", text: "United States", aliases: ["United States of America"], prefer: [/^\W*\(?\+?1\)?\s+united states( of america)?$/i, /^united states( of america)?\b(?!.*minor)/i, /^\+?1$/] };
    if (/\b(phone|mobile|cell|telephone)\b/.test(q) || type === "tel") return text("phone", p.phone);
    if (/address (line )?2|apartment|\bapt\b|suite|unit number|address line (3|two)/.test(q)) return { skip: true };
    if (/^(your |home |street |mailing |current |permanent |residential |physical |primary |legal |full )*address( line)?( ?1| one)?( \(.*\))?$|^street\b/.test(q)) {
      const whole = field.alone || /permanent|full|mailing/.test(q) || (field.kind === "textarea");
      return whole && known(p.address1) ? { ...text("address", [p.address1, p.city, [p.stateCode, p.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ")), check: !p.zip } : text("address1", p.address1);
    }
    if (/^(your |home |current |address )*(zip|postal|post ?code)|^what is (the|your) (zip|postal)( ?code)? of your (primary |current |home )?(residence|address)\W*$/.test(q)) return text("zip", p.zip);
    if (/^county\b/.test(q)) return text("county", p.county);
    if (/\b(college|university|school|company|office|job)\b/.test(q) && /city|state|location/.test(q)) return null;
    if (/^(your |home |current |what is your current |what )*(city|town)\b.{0,12}(state)/.test(q) || /^(where are you|what is your|your|candidate|current|please (list|provide) your)?\s?(current(ly)? )?(location|located|city of residence)\??( \(?city.*)?\??$/.test(q) || /^(if .{0,30}\b(us|u\.s\.?|united states),? )?(in )?(what|which) city and state do you (currently )?(reside|live)( in)?\W*$/.test(q)) {
      return text("location", [p.city, p.stateCode].filter(Boolean).join(", "), { search: [[p.city, p.state].filter(Boolean).join(", "), p.city], aliases: [`${p.city}, ${p.state}, United States`, `${p.city}, ${p.state}`, `${p.city}, ${p.stateCode}, USA`, `${p.city}, ${p.stateCode}, US`, ...(choice(field) ? [p.state, p.country, "United States of America"] : [])] });
    }
    if (/^(your |home |current |address )*(city|town)( of residence)?$/.test(q)) return text("city", p.city, { search: [p.city], aliases: [`${p.city}, ${p.state}, United States`, `${p.city}, ${p.stateCode}`, `${p.city}, ${p.stateCode}, US`, `${p.city}, ${p.stateCode}, USA`, `${p.city}, ${p.state}, US`] });
    if (/^(your |home |current |address |what )*(state|province|region|state ?(\/|or|,) ?(province|region|territory).*)( of residence)?( do you .*)?\??$/.test(q)) return known(p.state) ? { key: "state", text: p.state, aliases: [p.stateCode] } : ask("Not in your profile yet");
    if (/^(your |home |current |address |what )*country( ?\/ ?(region|territory))?( of residence)?( do you .*)?\??$/.test(q)) return { ...text("country", p.country), aliases: ["United States of America", "USA", "US", "United States (US)", "United States +1"] };
    if (/portfolio|personal (web)?site|^(your |personal |other )*(website|web site|web page|url)( ?\(?url\)?| link)?s?\b/.test(q) && q.length < 100) {
      return known(p.website) ? text("website", p.website) : known(p.github) && !/^other/.test(q) ? text("website", p.github, { check: true }) : { skip: true };
    }
    if (/^who is your (current|present|most recent|latest)( (or|\/) (previous|last|former|most recent))? employer\W*$/.test(q)) return text("employer", job.org);
    if (/^(current|most recent|present|latest)?.{0,24}\b(employer|company)\b/.test(q) && /current|recent|present|latest/.test(q) && !/\?.*why|before/.test(q)) return text("employer", job.org);
    if (/(current|most recent|present|latest).{0,24}\b(job title|title|position|role)\b/.test(q)) return text("jobTitle", job.title);
    if (/^(technical |key |relevant |your )*skills?$/.test(q)) return text("skills", (profile.skills || []).join(", "));
    return null;
  }

  // Choose from the options a question offers. Returns an index, or -1 when none clearly fits.
  function pick(answer, options) {
    const opts = options.map(clean);
    // Declining to answer is the person's choice to make.
    const declines = /^((no|yes)\W+)?(i )?(prefer not|decline|choose not|(do not|don't) (wish|want|care) to|(would )?rather not)\b|^no (answer|response)\b/i;
    const live = opts.map((o, i) => [o, i]).filter(([o]) => o && (answer.exact || !declines.test(o)) && !/^(select|choose|please select|--|-$|search)|\bno (results|options|matches)\b/i.test(o) && (answer.key === "sms" || !PROMISE.test(norm(o))));
    const first = (test) => (live.find(([o]) => test(o)) || [null, -1])[1];
    if (answer.exact) return first((o) => letters(o) === letters(answer.text));
    // Choices that say more than yes or no: where the person lives, or whether they could get a clearance.
    if (answer.key === "onsite" && live.some(([o]) => /relocat|\blocal\b|\bliv(e|ing)\b|\breside|campus/i.test(o)) || answer.key === "clearance" && live.some(([o]) => /obtain|eligib|clearable/i.test(o))) return -1;
    for (const re of answer.prefer || []) {
      const i = first((o) => re.test(o) && !(re === CITIZEN && NOT_CITIZEN.test(o)));
      // "Citizen by birth" next to "Citizen by naturalization" says more than the profile does.
      if (i >= 0 && re === CITIZEN && /\bbirth\b|\bborn\b|naturali[sz]/i.test(opts[i]) && live.filter(([o]) => re.test(o) && !NOT_CITIZEN.test(o)).length > 1) return -1;
      if (i >= 0) return i;
    }
    if (typeof answer.yes === "boolean") {
      const re = answer.yes ? /^(yes|y|true)\b/i : /^(no|n(?!\/)|false)\b(?!t)/i;
      // "Yes, I will require sponsorship" and "Yes, on a work visa" are not a plain yes.
      const visa = (o) => /^authorized|^workStatus/.test(answer.key) && /sponsor|\bvisa\b|work permit|\bopt\b|\bcpt\b|student/i.test(o) && !/\b(not|without|no)\b/i.test(o);
      const hits = live.filter(([o]) => re.test(o) && !visa(o));
      // "Yes, with sponsorship" next to "Yes, without sponsorship" is not ours to guess.
      if (hits.length > 1 && /^(relocate|onsite)$/.test(answer.key)) return -1;
      return hits.length === 1 ? hits[0][1] : first((o) => re.test(o) && o.length <= 5);
    }
    if (answer.iso && answer.key === "gradDate" || answer.key === "gradYear") {
      const hits = live.filter(([o]) => coversDate(o, answer.iso));
      return hits.length === 1 ? hits[0][1] : -1;
    }
    if (!known(answer.text)) return -1;
    if (answer.key === "gpa") {
      const n = Number(answer.text);
      return first((o) => { const m = /^(\d(?:\.\d+)?)\b(?!\s*(-|–|to))/.exec(o); return m && Number(m[1]) === n; });
    }
    const wants = [answer.text, ...(answer.aliases || [])].filter(Boolean).map(letters);
    for (const w of wants) { const i = first((o) => letters(o) === w); if (i >= 0) return i; }
    if (/^(state|country|city|saved|race)$/.test(answer.key)) return -1;
    const plain = (s) => letters(s).replace(/\b(the|at|of|in|and|a)\b/g, " ").replace(/\s+/g, " ").trim();
    for (const w of wants) { const i = first((o) => plain(o) === plain(w)); if (i >= 0) return i; }
    if (answer.key === "heardAbout") {
      const w = wants[0], hits = live.filter(([o]) => letters(o).startsWith(w + " ") && !/\b(message|ads?|sponsored|inmail|recruiter|learning|company|video)\b/i.test(o.replace(/\(.*/, "")));
      return w.length > 5 && hits.length === 1 ? hits[0][1] : -1;
    }
    for (const w of wants) if (w.length > 5) { const i = first((o) => letters(o).startsWith(w + " ")); if (i >= 0) return i; }
    return -1;
  }

  // Questions whose answer depends on the company, so an answer given once must not be reused.
  function reusable(label) {
    const q = norm(label);
    return q.length > 3 && !FOLLOW_UP.test(q) && !SECRET.test(q) && !PROMISE.test(q) && !PROTECTED.test(q) && !/\b(why|here|referr\w*|relatives?|related to|family|friends?|employees?|know any\w*|this (role|position|job|company|team|opportunity)|our|us|previously|ever (worked|been)|applied|interview\w*|agree|consent|certify|acknowledge|signature|salary)\b/.test(q);
  }

  const api = { PROMISE, answerFor, pick, reusable, majors, coversDate, norm, letters, clean, monthYear, dateChoices, DEGREES, MONTHS };
  root.JAF = Object.assign(root.JAF || {}, { answers: api });
  if (typeof module !== "undefined") module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
