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
eq("Have you ever worked at or with the Example Family Office in any capacity?", YN, "Yes", all);
typed("We are happy to provide accommodations for individuals with disabilities. Please let us know if you require any support.", "ASK", {}, all);
eq("Will you need to relocate in order to work from our office?", YN, "ASK", all);
eq("Do you reside in Austin or are you willing to relocate?", YN, "Yes", all);
eq("Are you based in Denver or willing to relocate?", YN, "No", all);
eq("Are you able to start on Tuesday, May 18th on-site?", YN, "ASK", all);
eq("Are you able to work from our NYC office at least three days per week?", YN, "Yes", all);
typed("If selected for the internship, what would be your preferred start date?", "May 2027", {}, all);
typed("If selected, please explain", "SKIP", {}, all);
typed("When could you start employment?", "May 2027", {}, all);
eq("Are you open to working out of our New York office 3x a week?", YN, "Yes", all);
typed("Available Date", "May 2027", {}, all);
typed("What is your most current GPA? (If recently graduated, provide your GPA at graduation)", "3.7", {}, { ...profile, education: [{ ...profile.education[0], gpa: "3.7" }] });
typed("Please state your full legal name:", "Jordan Rivera");
typed("When do you expect to complete your current degree program? Please answer in MM/YYYY format (e.g. 08/2022)", "May 2028");
typed("When do you expect to graduate from your current course of study (please indicate month & year)?", "May 2028", { kind: "textarea" });
eq("SMS", ["Yes - I consent to receiving SMS text messages", "No - I do not consent to receiving SMS text messages"], "Yes - I consent to receiving SMS text messages", all, "radio");
eq("WhatsApp", ["Yes - I consent", "No - I do not consent"], "ASK", all, "radio");
typed("Date", "ASK", {}, all); typed("Date", "ASK", { disabilityForm: true });
is(/^\d\d\/\d\d\/\d{4}$/.test(type("Date", { disabilityForm: true }, all)), true, "today on the disability form");
for (const [d, iso] of [["5/17/2027", "2027-05-17"], ["May 17, 2027", "2027-05-17"], ["2027-05-17", "2027-05-17"], ["May 2027", undefined], ["Immediately", undefined]]) is(answerFor("Start date", set({ startDate: d }), { kind: "text" }).iso, iso, d);

// Never answered for the person
for (const q of ["I certify that all information in my application is true and complete.", "Please print your name if you agree to the terms and conditions", "Social Security Number", "Date of Birth", "Have you previously applied to work at Example Corp?"]) typed(q, "ASK");
is(reusable("Why do you want to work here?"), false, "reusable"); is(reusable("What is your strongest coding language?"), true, "reusable");

console.log(failed ? `${failed} of ${count} failed` : `${count} answer tests passed`);
process.exit(failed ? 1 : 0);
