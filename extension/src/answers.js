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
  const ELSEWHERE = /\b(canad\w*|u\.?k\.?|united kingdom|great britain|ireland|europ\w*|e\.?u\.?|germany|france|india|australia|singapore|japan|israel|new zealand|mexico|brazil|netherlands|poland|spain|china|hong kong|taiwan|korea|switzerland)\b/i;
  const NOT_CITIZEN = /\bnot a\b|\bnon[- ]?(u\.?s|citizen)|dual|neither/i;

  const ask = (why) => ({ ask: why });
  const text = (key, value, extra) => known(value) ? { key, text: String(value), ...extra } : ask("Not in your profile yet");
  const yn = (key, value, extra) => typeof value === "boolean" ? { key, yes: value, ...extra } : ask("Not in your profile yet");

  function monthYear(iso) {
    const m = /^(\d{4})(?:-(\d{2}))?/.exec(iso || "");
    return m ? { year: m[1], month: m[2] ? Number(m[2]) : 0 } : null;
  }

  // A date with its day, however the person wrote it: "2027-05-17", "5/17/2027" or "May 17, 2027".
  function wholeDate(s) {
    const t = clean(s), two = (n) => String(n).padStart(2, "0");
    let m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(t);
    if (m) return t;
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t)) && Number(m[1]) <= 12) return `${m[3]}-${two(m[1])}-${two(m[2])}`;
    m = /^([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/i.exec(t);
    const at = m ? MONTHS.findIndex((x) => x.toLowerCase().startsWith(m[1].toLowerCase())) : -1;
    return at < 0 ? null : `${m[3]}-${two(at + 1)}-${two(m[2])}`;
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
    bachelor: [/^bachelor'?s?( degree)?( of science| \(.*\))?$/i, /^b\.?\s?s\.?(c\.?)?$|^bachelor.{0,4} of science/i, /bachelor.{0,30}(engineering|science|b\.?s)/i, /bachelor|undergrad/i, /^b\.?\s?s\b/i],
    master: [/master/i, /^m\.?\s?s\b/i], doctor: [/doctor|ph\.?\s?d/i], associate: [/associate/i], highschool: [/high school|ged/i],
  };

  function current(profile) { return (profile.education || []).find((e) => e.current) || (profile.education || [])[0] || {}; }
  function lastJob(profile) {
    const jobs = (profile.experience || []).filter((e) => e.kind !== "project");
    return jobs.find((e) => e.current) || jobs[0] || {};
  }

  function answerFor(label, profile, field = {}) {
    const q = norm(label), p = profile.person || {}, a = profile.answers || {}, edu = current(profile);
    const isChoice = choice(field);
    const long = field.kind === "textarea";
    if (!q) return ask("I could not read this question");

    const saved = profile.saved?.[letters(label)];
    if (known(saved)) return { key: "saved", text: String(saved), exact: true };

    // Follow-ups that only apply after some other answer. "If selected for the internship, when ..." is not one.
    if (!/^if (you('re| are)? )?((selected|hired)( for\b|,)|(hired|offered)\b)/.test(q) && /^(if|when|should)\b.{0,160}\bnon-?u\.?s|^(if|when|should)\b.{0,60}\b(other|yes|no|neither|nor|referred|selected|answered|so|not|applicable|above|employee referral|under 18|non-?u\.?s|sponsorship|currently hold)\b/.test(q) && !/consent|text message|sms/.test(q)) return { skip: true };
    if (/^other\b/.test(q) || /^(please )?(specify|explain|elaborate)\b/.test(q) && !/\b(your|the)\b/.test(q) || /additional details|if different/.test(q)) return { skip: true };

    // Private identifiers and promises are the person's to give.
    if (/social security|\bssn\b|date of birth|birth ?date|passport|driver'?s? licen|password|bank account|mother'?s maiden/.test(q)) return ask("Private detail, so I leave it to you");
    if (/\b(i|you) (hereby )?(agree|acknowledge|certify|consent|confirm|understand|attest|authorize|have read)\b|terms and conditions|privacy (policy|notice|statement)|signature|non-disclosure|do you (agree|consent|acknowledge|certify)/.test(q)) {
      if (/sms|text messag/.test(q)) return yn("sms", a.sms);
      return ask("A promise or consent, so I leave it to you");
    }
    if (/sms|text messag/.test(q)) return yn("sms", a.sms);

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
      return typeof a.hispanic === "boolean" ? { key: "hispanic", yes: a.hispanic, prefer: a.hispanic ? [/^(yes|hispanic)/i] : [/^no\b/i, /^not hispanic/i] } : ask("Not in your profile yet");
    }
    if (/\brace\b|^race(?=[a-z])|\bracial\b|\bethnic/.test(q)) {
      if (!known(a.race)) return ask("Not in your profile yet");
      // One list for both: "Hispanic or Latino" there covers any race. Without that choice, it is left to the person.
      if (a.hispanic === true) return isChoice ? { key: "race", prefer: [/^(i am |i identify as )?(hispanic|latin[oxa])/i], check: true } : ask("Depends on how this form combines race and ethnicity");
      return { key: "race", text: a.race, prefer: [new RegExp(`^(i am |i identify as )?${esc(a.race)}\\b(?! and\\b)`, "i")], check: a.hispanic === null || a.hispanic === undefined };
    }
    if (/veteran|military service|armed forces|served in the/.test(q)) {
      if (typeof a.veteran !== "boolean") return ask("Not in your profile yet");
      return { key: "veteran", yes: a.veteran, prefer: a.veteran ? [/^(yes|i am a|i identify)/i] : [/\bnot a (protected )?veteran/i, /^no\b/i, /not a veteran/i] };
    }
    if (/^(today'?s )?date( signed)?$/.test(q) && field.disabilityForm) {
      const now = new Date(), iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      return typeof a.disability === "boolean" ? { key: "today", text: iso.replace(/(\d+)-(\d+)-(\d+)/, "$2/$3/$1"), iso, check: true } : ask("Not in your profile yet");
    }
    if (/disabilit/.test(q)) {
      if (/accommodat/.test(q) && !/do you have a disabilit|disability status/.test(q)) return ask("About accommodations, so I leave it to you");
      if (typeof a.disability !== "boolean") return ask("Not in your profile yet");
      return { key: "disability", yes: a.disability, prefer: a.disability ? [/^yes/i] : [/^no\b/i, /do not have a disability/i] };
    }
    if (/pronoun/.test(q)) return text("pronouns", a.pronouns);

    // Eligibility and preferences. Blank in the profile until the person sets them.
    if (/\b18\b.{0,20}(year|age|older)|(least|over) 18|legal working age/.test(q)) return yn("over18", a.over18);
    if (/clearance/.test(q)) return isChoice && a.clearance === "None" ? { key: "clearance", text: "None", prefer: [/^(none|no\b|not applicable|n\/a|i do not)/i] } : text("clearance", a.clearance);
    if (/(previously|ever|currently|formerly|past|before|former|current).{0,40}(work|employ|intern|applied|interview)\w*.{0,30}\b(at|by|for|with|of|here)\b/.test(q) && !/^(please |list |current(ly)? (or|\/|employer)|most recent)/.test(q) && !/authori|eligib|years|student|industry/.test(q)) {
      if (/appl(y|ied)|interview/.test(q)) return ask("Depends on the company");
      if (/\b(relatives?|famil(y|ies)(?! office)|friends?|spouse|household)\b|related to|know any|individuals currently/.test(q)) return ask("About other people, so I leave it to you");
      if (/\b(client|competitor|vendor)\b/.test(q)) return ask("Depends on the company");
      if (a.previousEmployee === true && /current/.test(q) && !/previous|ever|former|past|before/.test(q)) return ask("Asks whether you work there now");
      return yn("previousEmployee", a.previousEmployee, { check: true });
    }
    if (/\bneed to relocate|relocation (be )?(needed|required|necessary)/.test(q)) return ask("Depends on where the job is");
    // "Based in Austin, or willing to relocate?" is a yes for someone already there.
    if (/\b(located|based|live|living|reside|residing|local)\b.{0,80}\bor\b.{0,40}relocat/.test(q) && a.relocate === false) {
      const here = [p.city, p.state].filter(known).some((x) => new RegExp(`\\b${esc(norm(x))}\\b`).test(q));
      return here ? { key: "relocate", yes: true, check: true } : { key: "relocate", yes: false, check: true };
    }
    if (/relocat/.test(q)) return /assistance|housing|stipend|cost|own/.test(q) ? ask("Depends on the offer") : yn("relocate", a.relocate);
    // Agreeing to one particular day is more than the profile says.
    if (/\b(able|available|can you|commit)\b.{0,60}\b(start|begin)/.test(q) && /\b(jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\.? \d{1,2}(st|nd|rd|th)?\b(?! ?\d)/.test(q)) return ask("Names a particular day, so I leave it to you");
    if (/on-?site|in[- ]person|in[- ]office|hybrid|\bcommut|\bwork(ing)? (from|in|at|out of) (our|the)\b.{0,60}\boffice|\boffice\b.{0,40}\bdays (per|a|each) week/.test(q) && /\b(able|willing|comfortable|open|available|can you)\b/.test(q)) return yn("onsite", a.onsite);
    if (/how did you (first )?(hear|learn|find)|hear about (us|this)|^(referral )?source$|where did you (hear|find|learn)/.test(q)) return text("heardAbout", a.heardAbout);
    if (/salary|compensation|pay (rate|expect)|hourly rate|desired pay/.test(q)) return text("salary", a.salary);
    if (/(available|able|earliest|ideal|preferred|desired|possible|anticipated).{0,30}\b(start|begin)|start date|when (can|could|would) you .{0,20}(start|begin)|^(date available|available date|availability date)$/.test(q)) return text("startDate", a.startDate, wholeDate(a.startDate) ? { iso: wholeDate(a.startDate) } : {});

    if (!long || q.length < 60 || /graduation (date|month|year|term)|^when (do|will|are) you.{0,50}(graduat|complet|finish)/.test(q)) {
      const e = education(q, edu, field);
      if (e) return e;
      const c = contact(q, p, profile, field);
      if (c) return c;
    }
    if (/^if\b/.test(q) && !isChoice && !/\?/.test(q)) return { skip: true };
    return ask(long ? "Written answer" : "Not in your profile yet");
  }

  function workAuthorization(q, a, isChoice) {
    const visa = /sponsor|\bvisa\b|h-?1-?b|\bcpt\b|\bopt\b(?! (in|out)\b)|\bf-?1\b|work permit|immigration/;
    const auth = /(authori[sz]ed|eligible|entitled|permitted|right to|legally (able|allowed)|legal authori\w+|proof of authori\w+|eligibility).{0,60}\bwork|work authori[sz]ation|employment eligibility|employment authori/;
    const citizen = [CITIZEN];
    const elsewhere = ELSEWHERE.test(q) && !US.test(q);
    const isUS = a.usCitizen === true;

    if (/\bdual\b|other (country|countries)|another country|countries of citizenship|\bcuba\b|\biran\b|north korea/.test(q)) return ask("Asks about other countries, so please answer it");

    // Only when DACA is the question, not one example of a valid status: "eligible if you are a citizen or ... DACA".
    // Mixed with work authorization outside brackets, it is left to the person.
    if (/\bdaca\b|deferred action/.test(q.replace(/\([^)]*\)?/g, " "))) return isUS && !/citizen|permanent resident|green card|work authori|(eligible|authori[sz]ed) to work/.test(q.replace(/\([^)]*\)?/g, " ")) ? { key: "daca", yes: false } : ask("Not in your profile yet");
    if (visa.test(q) || auth.test(q)) {
      if (/verifying with|granted solely/.test(q)) return ask("Not in your profile yet");
      if (elsewhere) return ask("Asks about working outside the U.S.");
      const compound = (q.match(/\?/g) || []).length > 1 && visa.test(q) && auth.test(q);
      if (/^(what|which) (type|kind)/.test(q) && !isChoice) return { skip: true };
      if (/without.{0,60}(sponsor|visa|restriction)/.test(q) && !/\b(will|do|would) you\b.{0,40}(require|need)/.test(q)) {
        return typeof a.workAuthorizedUS === "boolean" && typeof a.needsSponsorship === "boolean"
          ? yn("authorizedNoSponsor", a.workAuthorizedUS && !a.needsSponsorship, { prefer: isUS ? citizen : [] }) : ask("Not in your profile yet");
      }
      if (visa.test(q) && (/\b(require|requiring|need|request|seek|sponsor\w*|based on)\b/.test(q) || /\b(f-?1|cpt|opt)\b/.test(q) && !auth.test(q))) {
        if (typeof a.needsSponsorship !== "boolean") return ask("Not in your profile yet");
        // Two questions in one box: only a choice that spells out citizenship answers both.
        if (compound) return isUS && isChoice ? { key: "sponsorship", prefer: citizen } : ask("Two questions in one, so please answer it");
        return { key: "sponsorship", yes: a.needsSponsorship, prefer: a.needsSponsorship ? [] : [...(isUS ? citizen : []), /(do not|don't|will not|won't|not) (now |currently )?(or in the future )?(require|need)/i, /^none\b/i] };
      }
      if (/\b(status|which|what|describe|select|classification)\b/.test(q) && !/^(are|do|can|will) you\b/.test(q)) {
        if (!isUS) return ask("Not in your profile yet");
        return { key: "workStatus", text: "U.S. citizen", yes: a.workAuthorizedUS, prefer: [...citizen, /(authorized|eligible).{0,60}(any employer|without|no sponsor|no restriction|not require)/i] };
      }
      // Headed only "Work Authorization", with choices that turn out to be about sponsorship.
      const bare = /^(u\.?s\.? )?work authori[sz]ation$/.test(q) && a.needsSponsorship === false ? [/^no\b.{0,12}\b(will|do) not .{0,40}(require|need) .{0,20}sponsor/i] : [];
      return yn("authorized", a.workAuthorizedUS, { prefer: a.workAuthorizedUS ? [...(isUS ? citizen : []), ...bare, /^(yes, )?i am (legally )?authorized.{0,80}(any employer|without|not require|no sponsor|do not need)/i] : [] });
    }
    if (/clearance/.test(q) && !/are you a u\.?s\.? citizen|proof of u\.?s|indicate your citizenship/.test(q)) return null;
    if (/citizen|u\.?s\.? (person|national)|export[- ]control|\bitar\b|export (administration|regulation|law)/.test(q)) {
      if (elsewhere) return ask("Asks about citizenship outside the U.S.");
      if (!isUS) return ask("Not in your profile yet");
      if (/country of citizenship|citizenship country|(country|region|what citizenships?).{0,20}(have citizenship|do you hold)/.test(q)) return { key: "citizenCountry", text: "United States", prefer: [/^united states( of america)?( \(.*\))?$/i, /^usa?$/i] };
      if (/previously/.test(q)) return ask("Not in your profile yet");
      return { key: "citizen", text: "U.S. citizen", yes: true, prefer: [CITIZEN, /^(yes,? ?)?(i am )?(currently )?(a )?u\.?s\.? (person|national)/i] };
    }
    return null;
  }

  function education(q, edu, field) {
    q = q.replace(/^(please )?(provide|list|enter|select|indicate|confirm|share|re-confirm|include)( us)?( with)? (your|the)( current)? /, "");
    const grad = /\bgraduat|completion date|degree date|class of|\b(when|expect\w*|anticipat\w*|date|month|year)\b.{0,60}\b(complet|finish)\w* (of )?(your|the) (\w+ ){0,3}(degree|program|studies|education)/;
    const yesNo = /^(is|are|will|do|does|did|have|has|can)\b/.test(q);
    if (/\b(master'?s?|doctora\w*|ph\.?d|mba|graduate)\b.{0,12}gpa|gpa.{0,30}\b(graduate\b|doctora|master|ph\.?d)/.test(q)) {
      return { key: "otherGpa", prefer: [/^(other ?\/ ?)?(not applicable|n\/a|none)/i] };
    }
    if (/\bgpa\b|grade point|overall result/.test(q) && q.length < 160 && !/above|higher|least|minimum|greater/.test(q)) return text("gpa", edu.gpa);
    if (/(master'?s|doctora|ph\.?d|high school|graduate degree)/.test(q) && grad.test(q)) return /high school/.test(q) ? ask("Not in your profile yet") : q.length < 90 && !yesNo ? { skip: true } : null;
    if (!yesNo && grad.test(q) && /\bmajor\b/.test(q) && !choice(field)) {
      const d = monthYear(edu.end);
      return known(edu.field) && d ? { key: "majorAndDate", text: `${edu.field}, ${d.month ? MONTHS[d.month - 1] + " " : ""}${d.year}`, check: true } : ask("Not in your profile yet");
    }
    const attends = /(what|which) (school|college|university).{0,30}(attend|enrol|go to)/.test(q);
    if (!attends && !yesNo && !/\b(did you )?(begin|began|started?)\b/.test(q) && grad.test(q) && /\b(date|when|year|month|expected|anticipated|what|select)\b/.test(q) && !/\b(before|after|between|by|prior)\b.{0,20}\b(20\d\d|may|june|dec)/.test(q)) {
      const d = monthYear(edu.end);
      if (!d) return ask("Not in your profile yet");
      const m = d.month ? MONTHS[d.month - 1] : "";
      if (/month/.test(q) && !/year/.test(q)) return text("gradMonth", m, { iso: edu.end });
      if (/year/.test(q) && !/month|date/.test(q)) return text("gradYear", d.year, { iso: edu.end, prefer: dateChoices(edu.end) });
      return { key: "gradDate", text: `${m} ${d.year}`.trim(), iso: edu.end, prefer: dateChoices(edu.end), check: Boolean(edu.endApprox) };
    }
    if (/\?$/.test(q) && /(currently|are you).{0,30}(enrolled|pursuing|a (current )?student|attending)/.test(q) && !/master|ph\.?d|graduate (student|program|degree)|freshman|sophomore|junior|senior|rising|returning|engineering|science|major|discipline|field|upper|interested|\bat (?!an? )/.test(q) && !/\b(what|which)\b/.test(q)) {
      return yn("student", edu.current === true ? true : undefined, { check: true });
    }
    if (/^(what|which) year .{0,40}(complet|finish)\w* (your|the) (current )?(degree|studies|program)/.test(q)) return edu.end ? text("gradYear", edu.end.slice(0, 4), { iso: edu.end, prefer: dateChoices(edu.end) }) : ask("Not in your profile yet");
    if (yesNo || /internship program|\b(begin|began|started?|finish\w*)\b/.test(q)) return null;
    if (/(what|which|highest|current|level|type).{0,40}\b(degree|education|program)\b|^degree\b|\bdegree (type|level|program|pursuing|sought)|^(level of )?education( level)?$|degree.{0,12}pursu/.test(q) && !/complet|obtained|earned|achieved|attained|highest level of education|major|field|discipline/.test(q) || /pursuing.{0,30}completed/.test(q) && /degree/.test(q)) {
      if (!known(edu.level)) return ask("Not in your profile yet");
      return { key: "degree", text: edu.degree, search: ["Bachelor"], prefer: DEGREES[edu.level] || [], check: /highest/.test(q) };
    }
    if (/^(your |current |primary |intended |academic |college |what is your |what's your )*(major|field of study|discipline|area of study|course of study|concentration|degree major)\b/.test(q) || /(major|discipline).{0,14}(field of study|area of study)/.test(q) || /what (is|are) your (\w+ ){0,3}majors?/.test(q)) {
      return known(edu.field) ? { key: "major", text: edu.field, aliases: majors(edu) } : ask("Not in your profile yet");
    }
    if (/^(your |current |name of |most recent |what is your |select your |which )*(school|university|college|institution|academic institution)\b(?!.{0,40}(email|address|e-mail|city|location|organi[sz]ation|club|gpa|major))/.test(q) && q.length < 90 || attends) {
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
    if (/\brefer(r|ral|ence)|emergency|supervisor|manager|recruiter|parent|spouse|relative|guardian/.test(q)) return null;
    if (/linked ?in/.test(q)) return text("linkedin", p.linkedin);
    if (/git ?hub/.test(q)) return text("github", p.github);
    if (/(school|university|college|student|\.edu).{0,15}e-?mail/.test(q)) return text("schoolEmail", p.schoolEmail);
    if (/\be-?mail\b/.test(q) || type === "email") return text("email", p.email);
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
    if (/^(your |home |current )*(zip|postal|post ?code)/.test(q)) return text("zip", p.zip);
    if (/^county\b/.test(q)) return text("county", p.county);
    if (/\b(college|university|school|company|office|job)\b/.test(q) && /city|state|location/.test(q)) return null;
    if (/^(your |home |current |what is your current |what )*(city|town)\b.{0,12}(state)/.test(q) || /^(where are you|what is your|your|candidate|current|please (list|provide) your)?\s?(current(ly)? )?(location|located|city of residence)( \(?city.*)?\??$/.test(q)) {
      return text("location", [p.city, p.stateCode].filter(Boolean).join(", "), { search: [[p.city, p.state].filter(Boolean).join(", "), p.city], aliases: [`${p.city}, ${p.state}, United States`, `${p.city}, ${p.state}`, `${p.city}, ${p.stateCode}, USA`, ...(choice(field) ? [p.state, p.country, "United States of America"] : [])] });
    }
    if (/^(your |home |current )*(city|town)( of residence)?$/.test(q)) return text("city", p.city, { search: [p.city], aliases: [`${p.city}, ${p.state}, United States`, `${p.city}, ${p.stateCode}`] });
    if (/^(your |home |current |what )*(state|province|region|state ?(\/|or|,) ?(province|region|territory).*)( of residence)?( do you .*)?\??$/.test(q)) return known(p.state) ? { key: "state", text: p.state, aliases: [p.stateCode] } : ask("Not in your profile yet");
    if (/^(your |home |current |what )*country( of residence| \/ ?region|\/region|\/territory)?( do you .*)?\??$/.test(q)) return { ...text("country", p.country), aliases: ["United States of America", "USA", "US", "United States (US)", "United States +1"] };
    if (/portfolio|personal (web)?site|^(your |personal |other )*(website|web site|web page|url)( ?\(?url\)?| link)?s?\b/.test(q) && q.length < 100) {
      return known(p.website) ? text("website", p.website) : known(p.github) && !/^other/.test(q) ? text("website", p.github, { check: true }) : { skip: true };
    }
    if (/^(current|most recent|present|latest)?.{0,24}\b(employer|company)\b/.test(q) && /current|recent|present|latest/.test(q) && !/\?.*why|before/.test(q)) return text("employer", job.org);
    if (/(current|most recent|present|latest).{0,24}\b(job title|title|position|role)\b/.test(q)) return text("jobTitle", job.title);
    if (/^(technical |key |relevant |your )*skills?$/.test(q)) return text("skills", (profile.skills || []).join(", "));
    return null;
  }

  // Choose from the options a question offers. Returns an index, or -1 when none clearly fits.
  function pick(answer, options) {
    const opts = options.map(clean);
    const live = opts.map((o, i) => [o, i]).filter(([o]) => o && !/^(select|choose|please select|--|-$|search)|\bno (results|options|matches)\b/i.test(o));
    const first = (test) => (live.find(([o]) => test(o)) || [null, -1])[1];
    if (answer.exact) return first((o) => letters(o) === letters(answer.text));
    for (const re of answer.prefer || []) {
      const i = first((o) => re.test(o) && !(re === CITIZEN && NOT_CITIZEN.test(o)));
      if (i >= 0) return i;
    }
    if (typeof answer.yes === "boolean") {
      const re = answer.yes ? /^(yes|y|true)\b/i : /^(no|n|false)\b(?!t)/i;
      // "Yes, I will require sponsorship" and "Yes, on a work visa" are not a plain yes.
      const visa = (o) => /^authorized|^workStatus/.test(answer.key) && /sponsor|\bvisa\b|work permit|\bopt\b|\bcpt\b|student/i.test(o) && !/\b(not|without|no)\b/i.test(o);
      const hits = live.filter(([o]) => re.test(o) && !visa(o));
      // "Yes, with sponsorship" next to "Yes, without sponsorship" is not ours to guess.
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
    for (const w of wants) if (w.length > 5) { const i = first((o) => letters(o).startsWith(w + " ")); if (i >= 0) return i; }
    return -1;
  }

  // Questions whose answer depends on the company, so an answer given once must not be reused.
  function reusable(label) {
    const q = norm(label);
    return q.length > 3 && !/\b(why|here|referr\w*|relative|this (role|position|job|company|team|opportunity)|our|us|previously|ever (worked|been)|applied|interview\w*|agree|consent|certify|acknowledge|signature|password|social security|birth|salary)\b/.test(q);
  }

  const api = { answerFor, pick, reusable, majors, coversDate, norm, letters, clean, monthYear, dateChoices, DEGREES, MONTHS };
  root.JAF = Object.assign(root.JAF || {}, { answers: api });
  if (typeof module !== "undefined") module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
