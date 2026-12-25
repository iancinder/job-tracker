// Run: node extension/tests/answers.test.js
// Wordings are taken from real application forms. The person is made up.
const assert = require("assert");
const { answerFor, pick, coversDate, reusable } = require("../src/answers.js");
const profile = require("./fixtures/profile.json");

const choose = (label, options, p = profile, kind = "select") => { const a = answerFor(label, p, { kind, required: true }); return a.ask ? "ASK" : a.skip ? "SKIP" : options[pick(a, options)] ?? "NONE"; };
const type = (label, extra = {}, p = profile) => { const a = answerFor(label, p, { kind: "text", required: true, ...extra }); return a.ask ? "ASK" : a.skip ? "SKIP" : a.text ?? a.yes; };
const YN = ["Yes", "No"];
let failed = 0, count = 0;
const is = (got, want, name) => { count++; try { assert.strictEqual(got, want); } catch { failed++; console.log(`FAIL ${name}\n  got  ${got}\n  want ${want}`); } };
const eq = (label, options, want, p, kind) => is(choose(label, options, p, kind), want, label);
const typed = (label, want, extra, p) => is(type(label, extra, p), want, label);

// Wordings missed on real Greenhouse forms
eq("How would you describe your racial/ethnic background? (mark all that apply)", ["Black or of African descent", "East Asian", "Middle Eastern or North African", "White or European", "I don't wish to answer"], "White or European");
eq("Please indicate your race / ethnic group (choose all that apply)", ["Hispanic or Latino", "Middle Eastern or North African", "White (Not of Hispanic Origin)"], "White (Not of Hispanic Origin)");
eq("Do you require work authorization?", ["Yes", "No", "Unknown"], "No");
typed("What is the zip code of your primary residence?", "78701");
typed("What is the zip code of your current employer?", "ASK");
typed("Who is your current or previous employer?", "Longhorn Solar Racing");
typed("If located in the US, in what city and state do you reside?", "Austin, TX");
typed("Where are you currently located? (city, state)", "Austin, TX");

// Sponsorship and work authorization
eq("Are you legally authorized to work in the United States?*", YN, "Yes");
eq("Will you now or in the future require sponsorship for employment visa status (e.g., H-1B visa status, current F-1 visa)?", YN, "No");
eq("Is your eligibility is based on a work visa?", YN, "No");
eq("Will you require CPT (Curricular Practical Training) work authorization under an F-1 visa to work in this role?", YN, "No");
eq("U.S. Work Authorization: Are you legally authorized to work in the United States without requiring current or future employer sponsorship?", YN, "Yes");
eq("Do you currently have valid authorization to work in the United States (e.g., F-1 OPT, F-1 STEM OPT, CPT, H-1B, TN, E-3, L-2, O-1, or other work authorization)?", YN, "Yes");
eq("Work Authorization", ["Yes, I will require sponsorship now or in the future", "No, I will not require sponsorship"], "No, I will not require sponsorship");
eq("Are you legally authorized to work in the United States?", ["YES: If you currently hold a valid work permit (such as OPT, CPT, or an existing H-1B transfer).", "NO: If you do not have any active, legal authorization to work in the country right now."], "NONE");
eq("Will you require sponsorship for employment now or in the future?", ["I am a U.S. citizen or permanent resident (Green Card holder)", "I currently hold an H-1B visa and would need a transfer"], "I am a U.S. citizen or permanent resident (Green Card holder)");
eq("Will you now or at any time in the future require sponsorship for employment visa status (e.g. H1B, OPT)?", ["OPT", "H1B", "TN", "None", "Other"], "None");
eq("Do you now or will you in the future require sponsorship to work in the United States of America?", ["I am authorized to work in the United States and will not require sponsorship now or in the future", "I will require sponsorship"], "I am authorized to work in the United States and will not require sponsorship now or in the future");
eq("Would you like to be invited to our recruiting events? You’ll have the option to opt out at any time.", YN, "ASK");
eq("You can choose to receive recruitment marketing communications from us. You can opt out at any time.", YN, "ASK");
eq("Work authorization under university programs (such as CPT) is granted solely by academic institutions. Candidates are responsible for verifying with their DSO.", YN, "ASK");
eq("Are you legally authorized to work in Canada?", YN, "ASK");
eq("Are you legally entitled to work in New Zealand?", YN, "ASK");
eq("If under 18 years of age, can you furnish a work permit to authorize your employment", YN, "SKIP");
typed("Should you require sponsorship in the future, please note below which type of sponsorship (e.g. H1-B, O-1, STEM OPT, etc.)", "SKIP");
typed("Is there any other context you’d like to share about your U.S. Immigration sponsorship needs?", "ASK");

// Citizenship and export control
const LIST = ["1) U.S. citizen or national of the United States", "2) U.S. lawful permanent resident (green card holder)", "3) Refugee under 8 U.S.C 1157", "6) Other"];
eq("Citizenship Status", LIST, LIST[0]);
eq("Citizenship Status", ["U.S. lawful permanent resident", "I am not a U.S. citizen", "I am a U.S. Citizen."], "I am a U.S. Citizen.");
eq("To conform to U.S. Government space technology export regulations, please state which of the following applies to you:", ["None of the above", "I am a U.S. Citizen."], "I am a U.S. Citizen.");
eq("Are you a U.S. person, defined as a U.S. citizen or national, lawful permanent resident, refugee or asylee?", YN, "Yes");
eq("If you are neither a US Citizen nor a Permanent Resident, have you been granted Refugee or Asylum status by the US Government?", YN, "SKIP");
eq("If you are not a US Citizen, are you a Permanent Resident?", YN, "SKIP");
eq("What citizenships have you previously held? Select all that apply.", ["None previously held", "United States"], "ASK");
eq("Do you hold citizenship in any of the following countries: Cuba, Iran, North Korea, Syria?", YN, "ASK");
eq("Are you eligible to obtain and maintain a U.S. Government Clearance (Requires U.S Citizenship)?", YN, "ASK");
eq("In which country/region do you have citizenship?", ["Uganda", "United States Minor Outlying Islands", "United States of America (USA)"], "United States of America (USA)");

// Graduation dates, including ranges
const grad = "What is your anticipated graduation date?";
eq(grad, ["Before September 2027", "December 2027 - August 2028", "September 2028 or later"], "December 2027 - August 2028");
eq(grad, ["Sept - Dec 2027", "Jan - April 2028", "May - Aug 2028", "Other"], "May - Aug 2028");
eq(grad, ["Fall 2027", "Spring 2028", "Fall 2028"], "Spring 2028");
eq(grad, ["Before September 2027", "September 2028 or later"], "NONE");
eq("Select your anticipated bachelor's degree graduation date", ["04/2028", "05/2028"], "05/2028");
eq("What year will you graduate?", ["2026", "2027", "2028"], "2028");
eq("What is your anticipated graduation year?", ["2025", "2026", "2027 & later"], "2027 & later");
eq("What year do you intend to complete your degree?", ["2027", "2028"], "2028");
eq("Is your expected graduation date in 2028 or later?", YN, "ASK");
eq("Select your anticipated master's degree graduation date", ["05/2028"], "SKIP");
typed("When did you graduate from High School?", "ASK");
typed("When did you begin your current degree program? Please answer in MM/YYYY format (e.g. 08/2022)", "ASK");
is(coversDate("After January 2029", "2028-05"), false, "after"); is(coversDate("2027 or later", "2028-05"), true, "or later");

// GPA and education
eq("GPA (Undergraduate)", ["4.0 out of 4.0", "Not Applicable"], "ASK");
eq("GPA (Graduate)", ["Other/Not Applicable", "4.0 out of 4.0"], "Other/Not Applicable");
const withGpa = { ...profile, education: [{ ...profile.education[0], gpa: "3.80" }] };
eq("GPA (Undergraduate)", ["3.9 out of 4.0", "3.8 out of 4.0", "Not Applicable"], "3.8 out of 4.0", withGpa);
eq("GPA", ["3.5 - 3.79", "3.8 - 4.0"], "NONE", withGpa);
eq("School", ["University of Texas at Dallas", "University of Texas - Austin"], "University of Texas - Austin");
eq("Discipline", ["Accounting", "Engineering", "Other"], "Engineering");
eq("Highest level of education achieved", ["High School", "Bachelor's"], "ASK");
eq("Are you currently enrolled at Northeastern University?", YN, "ASK");
eq("Are you currently pursuing a graduate degree?", YN, "ASK");
typed("Please provide your current college or university-issued email address (e.g., name@university.edu).", "ASK");

// Voluntary questions
eq("Race", ["Hispanic or Latino", "White (Not Hispanic or Latino)", "Asian"], "White (Not Hispanic or Latino)");
eq("What is your ethnicity?", ["White and Black Caribbean", "Prefer not to say"], "NONE");
const set = (answers, more = {}) => ({ ...profile, ...more, answers: { ...profile.answers, ...answers } });
eq("Race", ["White (Not Hispanic or Latino)"], "NONE", set({ hispanic: true }));
eq("Race", ["White (Not Hispanic or Latino)", "Hispanic or Latino", "Two or More Races (Not Hispanic or Latino)"], "Hispanic or Latino", set({ hispanic: true }));
eq("Are you Hispanic/Latino?", YN, "ASK");
eq("Please indicate your gender.", ["Female", "Male"], "Male");
eq("What is your gender/gender identity?", ["Woman", "Man"], "Man");
eq("Do you identify as transgender?", YN, "ASK");
eq("Veteran Status", ["I am not a protected veteran", "I identify as one or more of the classifications of a protected veteran"], "I am not a protected veteran", { ...profile, answers: { ...profile.answers, veteran: false } });

// Contact details
typed("Preferred First Name", "Jordan"); typed("Preferred First Name", "SKIP", { required: false });
typed("Name Pronunciation", "ASK"); typed("Please provide your Zip Code", "78701"); typed("Physical Address", "100 Example Street");
typed("What city and state is the college/university located in?", "ASK");
typed("Take this builder's quiz: https://example.github.io/quiz/", "ASK");
eq("Which U.S. State or Canadian Province do you reside in?", ["Ontario", "Texas"], "Texas");

// Wordings from real Lever and Ashby forms
const all = set({ previousEmployee: true, disability: false, onsite: true, relocate: false, startDate: "May 2027", sms: true });
eq("Do you have any relatives currently working or committed to work at Example LLP?", YN, "ASK", all);
eq("Are you currently employed by a client, partner, or competitor of Example?", YN, "ASK", all);
eq("Are you currently working as a contract or contingent worker at Example?", YN, "ASK", all);
typed("First Name and Last Name", "Jordan Rivera");
typed("We are happy to provide accommodations for individuals with disabilities. Please let us know if you require any support.", "ASK", {}, all);
eq("Will you need to relocate in order to work from our office?", YN, "ASK", all);
eq("Are you able to start on Tuesday, May 18th on-site?", YN, "ASK", all);
const mover = set({ onsite: true, relocate: true });
eq("Are you able to work from our NYC office at least three days per week?", YN, "Yes", mover);
typed("If selected for the internship, what would be your preferred start date?", "May 2027", {}, all);
typed("If selected, please explain", "SKIP", {}, all);
typed("When could you start employment?", "May 2027", {}, all);
eq("Are you open to working out of our New York office 3x a week?", YN, "Yes", mover);
typed("Available Date", "May 2027", {}, all);
typed("What is your most current GPA? (If recently graduated, provide your GPA at graduation)", "3.7", {}, { ...profile, education: [{ ...profile.education[0], gpa: "3.7" }] });
typed("Please state your full legal name:", "Jordan Rivera");
typed("When do you expect to complete your current degree program? Please answer in MM/YYYY format (e.g. 08/2022)", "May 2028");
typed("When do you expect to graduate from your current course of study (please indicate month & year)?", "May 2028", { kind: "textarea" });
eq("SMS", ["Yes - I consent to receiving SMS text messages", "No - I do not consent to receiving SMS text messages"], "Yes - I consent to receiving SMS text messages", all, "radio");
eq("Check Yes or No to indicate your agreement to receive text message updates from Example regarding your job application. Frequency may vary. Message and data rates may apply. Reply STOP to opt out of future messaging.", ["Yes - I consent to receiving text messages", "No - I do not consent to receiving text messages"], "Yes - I consent to receiving text messages", all, "radio");
eq("WhatsApp", ["Yes - I consent", "No - I do not consent"], "ASK", all, "radio");
typed("Date", "ASK", {}, all); typed("Date", "ASK", { disabilityForm: true });
is(answerFor("Date", all, { disabilityForm: true }).key, "today", "the date on the disability form");
for (const [d, iso] of [["5/17/2027", "2027-05-17"], ["May 17, 2027", "2027-05-17"], ["2027-05-17", "2027-05-17"], ["May 2027", undefined], ["Immediately", undefined]]) is(answerFor("Available start date", set({ startDate: d }), { kind: "text" }).iso, iso, d);

// Veteran status and the date beside a signature
const SIGNED_VET = ["I identify as a veteran, just not a protected veteran", "I identify as one or more of the classifications of protected veterans", "I am not a veteran", "I do not wish to self-identify"];
eq("Veteran Status", SIGNED_VET, "I am not a veteran", { ...profile, answers: { ...profile.answers, veteran: false } });
eq("Veteran Status", SIGNED_VET, "I identify as one or more of the classifications of protected veterans", { ...profile, answers: { ...profile.answers, veteran: true } });
is(answerFor("Date signed*", profile, {}).key, "today", "date signed");
eq("Are you able to work on site at this location?", YN, "No", { ...profile, answers: { ...profile.answers, onsite: false } });

// The common answers set, every yes and then every no. "a / b" below is what the yes and the no profile give.
const common = (b) => ({ ...profile, person: { ...profile.person }, answers: { ...profile.answers, hispanic: b, veteran: b, disability: b, over18: b, previousEmployee: b, relocate: b, onsite: b, sms: b, heardAbout: "LinkedIn", clearance: "None", startDate: "05/18/2027", salary: "$30 per hour", pronouns: "He/Him" }, education: [{ ...profile.education[0], gpa: "3.71" }] });
const YES = common(true), NO = common(false);
const both = (label, want, options = YN) => is(`${choose(label, options, YES)} / ${choose(label, options, NO)}`, want, label);
const wrote = (label, want, p = YES) => typed(label, want, {}, p);
const asks = (...labels) => { for (const q of labels) both(q, "ASK / ASK"); };

// Plain wordings are answered
both("Are you 18 years of age or older?", "Yes / No"); both("Are you over the age of 18?", "Yes / No"); both("Are you of legal working age (18+)?", "Yes / No");
both("Are you willing to relocate?", "Yes / No"); both("Willing to relocate?", "Yes / No"); both("Are you willing to work onsite?", "Yes / No");
both("This is not a remote position. Are you able to work on-site?", "Yes / No"); both("Are you willing and able to work in the office 5 days a week?", "Yes / No");
both("Have you ever served in the Armed Forces of the United States of America (including the Reserves and National Guard)?", "Yes / No");
both("By selecting YES, I consent to receive recruiting SMS messages from Example Corp at the phone number provided on my job application.", "Yes / No");

// Negated or turned around
asks("Are you under 18 years of age?", "Are you 18 years of age or younger?", "Are you between 16 and 18 years old?", "Are you unable to relocate for this role?", "Is there anything that would prevent you from relocating?", "Will you need to relocate for this position?", "Is there any reason you would not be able to work on-site?", "Would you like to opt out of SMS messages?", "Would you like to stop receiving text messages?",
  "Have you never worked for our company?", "Will you now or in the future NOT require sponsorship?", "I will not require sponsorship now or in the future.", "Please confirm that you will not require visa sponsorship now or in the future.", "Are you unable to work in the U.S. without sponsorship?", "Are you not authorized to work in the United States?", "Are you a non-U.S. citizen?", "Are you a non-US person?", "Are you ineligible for access to export controlled technology?", "Are you a citizen of a country other than the United States?");
is(choose("I do not require sponsorship to work in the United States", ["True", "False"], YES), "ASK", "negated sponsorship statement");

// About someone or something else
asks("Are you related to a current employee of Example Corp?", "Do you have any relatives currently working here?", "Do you know any current or former employee of Example Corp or any of its affiliates?", "Are you a spouse or partner of someone who has ever served in the Armed Forces of the United States of America?", "Is your spouse authorized to work in the U.S.?", "Has your employer ever sponsored you for a visa?",
  "We are happy to provide accommodations for individuals with disabilities. Please let us know if you require any support during the interview process.", "Do you need an accommodation due to a disability to complete this application?", "Are you able to perform the essential functions of the job with or without reasonable accommodation for a disability?", "Do you require any reasonable adjustments to take part in the recruitment process? (Do not include VISA or relocation expectations)",
  "Have you ever worked with embedded systems?", "Have you ever worked for a startup?", "Have you ever been employed by the federal government?", "Are you currently employed by a client, partner, or competitor of Example Corp?", "Have you ever been discharged from employment by any employer?", "Do you have past internship or project experience with iOS/Swift development listed on your resume?",
  "Do you have experience with export control regulations?", "Have you served in the role of team lead?", "Are you currently serving in the Armed Forces of the United States?", "Have you ever held an F-1 visa?", "Are you able to attend an in-person interview?", "Are you available to start on June 1, 2027?", "Is your GPA above 3.0?", "Are you pursuing a career in software?");

for (const q of ["Does your work authorization expire?", "Will you need employer support to obtain work authorization?"]) is(choose(q, YN, YES), "NONE", q);

// Two questions in one, or more than the profile says
asks("Are you at least 18 years old and able to lift 50 pounds?", "Do you require visa sponsorship and relocation support?", "Are you legally authorized to work in the United States and willing to relocate?", "Are you legally authorized to work in the United States/Canada?", "We are unable to provide visa sponsorship. Are you legally authorised to work in the US and able to work from the Houston office for the full duration of the internship?",
  "Are you able to work on-site full-time from January through June 2027?", "Are you comfortable with working onsite 5 days a week and commit to 55 hours per week?", "Are you located in the DMV area and open to a hybrid work schedule?", "Are you willing to relocate to London, UK?", "If offered a full-time role upon completion of your degree, would you be willing to relocate permanently?", "Are you a veteran or do you have a disability?");
is(choose("Will you need CPT or OPT, or are you a U.S. citizen?", YN, YES), "NONE", "sponsorship or citizen");
is(choose("Do you currently have unrestricted work authorization for the United States, or would you require sponsorship for a working visa?", ["I would require sponsorship.", "I have unrestricted work authorization and would NOT require sponsorship."], YES), "I have unrestricted work authorization and would NOT require sponsorship.", "unrestricted or sponsorship");
is(choose("We are unable to sponsor work visas for this position. Can you meet this requirement?", YN, YES), "NONE", "refers to a rule");
is(choose("If you require visa-based work authorization, will you be able to maintain it without employer sponsorship?", ["Yes", "No", "N/A"], YES), "N/A", "conditional visa");
eq("Due to federal regulations, applicants must be U.S. citizens or lawful permanent residents. Are you eligible?", YN, "Yes");
eq("Please indicate your citizenship below:", ["I am a U.S. citizen or national by birth in the U.S.", "I am a U.S. citizen through naturalization", "I am not a U.S. citizen"], "NONE");
eq("Citizenship", ["Citizen (United States of America)", "Temporary Visa"], "Citizen (United States of America)");

// Where the person lives. The made-up person lives in Austin.
both("Do you live in the Austin area or are you willing to relocate?", "Yes / ASK");
both("Are you local to Los Angeles or willing to relocate?", "Yes, I am willing to relocate / ASK", ["Yes, I am local to the LA area", "Yes, I am willing to relocate", "No, I am not local or willing to relocate"]);
both("Are you local to NYC and able to commute in for a Hybrid work schedule?", "ASK / ASK", ["Yes, local to NYC", "No, but willing to relocate to NYC"]);
both("Are you able to commute to Seattle, WA for an in-person internship?", "NONE / NONE", ["Yes", "No - willing to relocate"]);
is(choose("Are you able to work onsite in Denver, CO?", YN, { ...YES, answers: { ...YES.answers, relocate: false } }), "ASK", "onsite elsewhere without relocating");
is(choose("Are you able to work onsite in our Austin office?", YN, { ...YES, answers: { ...YES.answers, relocate: false } }), "Yes", "onsite at home");

// A yes to "worked here before" cannot hold for every company
both("Have you previously worked as an intern or co-op at Example Corp?", "ASK / No");
both("Are you a former employee or contractor at Example Corp?", "ASK / Neither", ["Former Employee", "Former Contractor", "Neither"]);
both("Have you ever been employed by Example Corp?", "ASK / I have never worked for Example", ["I have never worked for Example", "I have worked for Example"]);
wrote("If you were previously employed by Example Corp, please enter your title.", "SKIP", NO);

// Clearance: none held is not "cannot get one"
const cleared = (label, options, want) => is(choose(label, options, YES), want, label);
cleared("Do you currently hold a security clearance?", YN, "No"); cleared("Are you eligible for a DoD security clearance?", YN, "ASK"); cleared("Clearance Eligibility", YN, "ASK"); cleared("Are you willing to obtain a security clearance?", YN, "ASK"); cleared("Have you ever been denied a security clearance?", YN, "ASK");
cleared("Security clearance", ["No clearance, but eligible", "No clearance, not eligible", "Secret"], "NONE"); cleared("Active Security Clearance(s)", ["Secret", "Not Applicable"], "Not Applicable");

// Pay, dates, GPA and source
for (const q of ["What are your salary expectations?", "Desired Hourly Rate"]) wrote(q, "$30 per hour");
for (const q of ["What is your current base salary?", "What are your annual salary requirements?", "What are your salary expectations in NZD?", "What forms of deferred compensation do you currently have?", "What is your minimum salary requirement?"]) wrote(q, "ASK");
wrote("What is your earliest start date?", "05/18/2027"); wrote("Internship Start Date (MM/YYYY)", "05/2027"); wrote("Desired Start Date (MM/DD/YY)", "05/18/27"); wrote("Earliest Start Date (YYYY-MM-DD)", "2027-05-18");
cleared("When are you available to start?", ["May 2027", "June 2027"], "May 2027");
for (const q of ["What dates are you available to start and finish your internship?", "Start Date", "Employment Start Date", "If offered a full-time position upon graduation, what is your earliest available start date?", "Can you complete a 6 month internship starting January 2027? Please note there is flexibility for a sooner start date.", "When can you work onsite in San Francisco?", "Where would you be willing to relocate?", "If you wish to receive information via text/SMS, please indicate the cell number below."]) wrote(q, "ASK");
wrote("What is your current cumulative GPA?", "3.71"); for (const q of ["What is your major GPA?", "High School GPA", "What is your GPA on a 5.0 scale?", "GPA Scale", "Optional Comments on GPA"]) wrote(q, "ASK");
is(choose('Undergraduate GPA: Select "Not Applicable" if you do not have a graduate GPA', ["Not Applicable", "3.71"], YES), "3.71", "undergraduate GPA"); wrote("Graduate GPA", "SKIP");
cleared("How did you hear about us?", ["LinkedIn Direct Message", "LinkedIn Job Posting"], "LinkedIn Job Posting"); cleared("How did you hear about us?", ["LinkedIn Post", "LinkedIn Jobs"], "NONE"); wrote("How did you hear about this job? If a current employee told you, please list their name.", "LinkedIn"); wrote("How did you learn about embedded systems?", "ASK");

// Voluntary choices
const VET = ["I identify as a veteran, just not a protected veteran", "I am not a veteran", "I identify as one or more of the classifications of a protected veteran", "I do not wish to self-identify"];
both("Veteran Status", `${VET[2]} / ${VET[1]}`, VET);
both("Veteran Status", "NONE / I am not a protected veteran", ["I am a disabled veteran", "I am a recently separated veteran", "I am not a protected veteran"]);
both("Disability Status", "Yes, I have a disability / No, I do not have a disability", ["No answer", "No, I do not have a disability", "Yes, I have a disability"]);
both("Ethnicity", "Hispanic or Latino / Not Hispanic or Latino", ["Hispanic or Latino", "Not Hispanic or Latino"]);
both("Ethnicity", "NONE / NONE", ["White - British", "White - Irish"]); both("Race", "NONE / White: A person having origins in Europe", ["White (Hispanic or Latino)", "White: A person having origins in Europe"]);
both("Are you Hispanic?", "Yes / No", ["N/A", "Yes", "No"]);

// Contact details are not answers to questions about them
for (const q of ["Did you apply through LinkedIn?", "Current employer phone number", "What do you like about your current role?", "Have you included a portfolio with your application?"]) wrote(q, "ASK");
// "If other, please specify" means something else on every form
is(reusable("If other, please specify"), false, "follow-up"); is(type("Please specify", {}, { ...profile, saved: { "please specify": "Podcast" } }), "SKIP", "saved follow-up");

// Never answered for the person
for (const q of ["I certify that all information in my application is true and complete.", "Please print your name if you agree to the terms and conditions", "Social Security Number", "Date of Birth", "Have you previously applied to work at Example Corp?"]) typed(q, "ASK");
is(reusable("Why do you want to work here?"), false, "reusable"); is(reusable("What is your strongest coding language?"), true, "reusable");

console.log(failed ? `${failed} of ${count} failed` : `${count} answer tests passed`);
process.exit(failed ? 1 : 0);
