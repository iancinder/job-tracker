"""Decides whether a posting is an internship, whether it is ruled out, and its tier.

Rule of thumb: only clear mismatches are filtered; everything else is ranked.
Edit the lists here to tune what you see.
"""
import html
import re

GRAD_YEAR = 2028  # Expected Spring 2028


def rx(p):
    return re.compile(p, re.I)


INTERN = rx(r"\bintern(s|ships?)?\b|\bco-?ops?\b|\bco op\b|\bsummer (analyst|associate|student)\b|\bstudent (trainee|worker|engineer|researcher)\b|\bundergraduate\b")
NOT_INTERN = rx(r"\b(manager|director|recruiter|coordinator|head) (of|,|-)? ?(intern|university|campus)|\bintern(ship)? (program )?(manager|coordinator|recruiter)\b|\b(co-?op) (bank|store|member|advertising)\b")

# ---- Role areas: first match wins, so order matters. ------------------------
STRONG, REALISTIC, LONG = "strong", "realistic", "long"
NON_ENG = rx(r"\b(marketing|production (coordinator|assistant)|internal controls?|access control|project controls?|ad sales|sales|account(ing|ant)?|financ(e|ial)|legal|(?<!control )law|paralegal|human resources|hr|people|talent|recruit(ing|ment|er)|communications?( intern)?$|public relations|social media|brand|content|copywrit\w+|journalis\w+|editorial|policy|government (affairs|relations|operations)|tax|audit|treasury|payroll|procurement|sourcing|buyer|supply chain|logistics|warehouse|retail|merchandis\w+|customer (success|service|experience)|member experience|events?|graphic|fashion|interior|ux|ui|user experience|industrial design|product design(er)?|visual design\w*|nurs\w+|pharmac\w+|clinical|medical affairs|patient|therap\w+|social work|teach\w+|education|real estate|insurance|underwrit\w+|actuar\w+|investment|equity|wealth|banking|business (development|operations|analyst|strategy|administration)|strategy|operations? (management|associate)|export compliance|total rewards|environmental health|ehs|safety specialist|chaplain|culinary|hospitality|video|film|music|photograph\w+|animation|community|philanthropy|administrative)\b")
ENG_WORD = rx(r"\b(engineer(s|ing)?|software|firmware|developer|embedded|robot\w*|machine learning|data scien\w+|technical)\b")

AREAS = [
    ("Chip design", LONG, rx(r"\b(asic|rtl|vlsi|soc|digital (ic|design)|analog|mixed.signal|ic design|physical design|design verification|silicon|circuit design|fpga|serdes|cpu|gpu (arch\w*|design)|computer architecture|dft|layout|mmic)\b")),
    ("Quant", LONG, rx(r"\b(quant(itative)?|trad(er|ing))\b")),
    ("Embedded / firmware", STRONG, rx(r"\b(embedded|firmware|microcontroller|rtos|device driver|bsp)\b")),
    ("Controls / GNC", STRONG, rx(r"(?<!access )(?<!internal )(?<!document )(?<!project )(?<!financial )(?<!inventory )(?<!quality )\b(controls?|gnc|guidance|navigation|flight software|mechatronics?|motor|actuat\w+|autopilot|plc|scada)\b(?! (desk|room))")),
    ("Power / energy", STRONG, rx(r"\b(power|grid|energy|utility|utilities|substation|transmission|distribution|inverter|battery|batteries|bms|charging|high voltage|relay|(?<!fire )protection engineer\w*|renewables?|solar|nuclear)\b")),
    ("Robotics / autonomy", STRONG, rx(r"\b(robot\w*|autonom\w+|perception|slam|motion planning|drones?|uas|uav)\b")),
    ("Electrical / hardware", STRONG, rx(r"\b(electrical|electronics?|hardware|pcb|avionics|instrumentation|sensors?|ece|ee|electro\w*)\b")),
    ("Test / validation", STRONG, rx(r"\b(test|validation|verification|hil|hardware.in.(the.)?loop|reliability|v&v)\b")),
    ("Chip product / apps", REALISTIC, rx(r"\b(semiconductor|wafer|fab|lithography|product engineer\w*|yield|photonics?|optic\w*|laser|rf|radio|antenna|signal processing|dsp|wireless|radar|communications? (systems?|engineer\w*))\b")),
    ("ML / data", REALISTIC, rx(r"\b(machine learning|deep learning|ml|ai|artificial intelligence|computer vision|nlp|llm|data (scien\w+|engineer\w*|analy\w+|analytics)|analytics|reinforcement learning)\b")),
    ("Software", REALISTIC, rx(r"\b(software|swe|sde|developer|development engineer|full.?stack|back.?end|front.?end|web|mobile|ios|android|cloud|devops|sre|site reliability|infrastructure|platform|compiler|programm\w+|computer science|cyber\w*|security engineer\w*|information (technology|security|systems)|it|network\w*|simulation|qa|gameplay)\b")),
    ("Technical product", LONG, rx(r"\b(product manage\w+|product manager|technical program|program manage\w+|project manage\w+|tpm|apm)\b")),
    ("Manufacturing / automation", REALISTIC, rx(r"\b(manufacturing|automation|process engineer\w*|production|quality|industrial engineer\w*|industrialization|equipment|maintenance engineer\w*|tooling)\b")),
    ("Field / applications", REALISTIC, rx(r"\b(field|applications? engineer\w*|solutions?|sales engineer\w*|commissioning|forward deployed|deployment|support engineer\w*|technical (support|service|sales))\b")),
    ("Systems", REALISTIC, rx(r"\b(systems?|integration|mission|space(craft)?|satellite|ground)\b")),
    ("Research", LONG, rx(r"\b(research\w*|scien(ce|tist)|laboratory|lab|r&d|physics)\b")),
    ("Mechanical / aero", LONG, rx(r"\b(mechanical|aero\w*|propulsion|thermal|structur\w+|cad|turbomachinery|fluids?|vehicle|materials?|additive|industrial)\b")),
]
OTHER_DISCIPLINE = rx(r"\b(civil|geotech\w*|chemical|chemist(ry)?|biolog\w+|biomed\w+|biotech\w*|genom\w+|architectural (intern|design\w*|engineer\w*)|landscape architect\w*|construction|surveying|water resources|wastewater|traffic|roadway|bridge|petroleum|reservoir|geolog\w+|environmental|agricultur\w+|food science|landscap\w+|toxicolog\w+|immunolog\w+)\b")
SPECIFIC_EE = rx(r"\b(electrical|firmware|embedded|hardware|software|robot\w*|electronics?|controls engineer\w*|power systems?|machine learning|automation)\b")

# Very selective employers: software/ML roles there are ranked as long shots.
SELECTIVE = rx(r"^(google|alphabet|meta|apple|openai|anthropic|netflix|nvidia|microsoft|amazon|stripe|databricks|jane street|citadel|citadel securities|hudson river|two sigma|de shaw|d\. ?e\. ?shaw|optiver|imc|jump trading|waymo|deepmind|xai|scale ai|figma|palantir|ramp|notion|cursor|anysphere|snowflake|spacex|tiktok|bytedance|roblox|airbnb|uber|x, the moonshot)\b")

# ---- Degree and graduation date --------------------------------------------
GRAD_TITLE = rx(r"\b(ph\.?\s?d\.?|doctora\w+|mba|m\.?b\.?a|master'?s|msc?\b|m\.s\.|graduate(?! program)|post.?doc\w*|j\.?d\.?)\b(?!\s*/?\s*undergrad)")
UNDERGRAD = rx(r"\b(undergrad\w*|bachelor'?s?|b\.?s\.?c?|b\.?s\.?/m\.?s|bs/ms|junior|sophomore|rising senior|associate'?s)\b")
GRAD_REQUIRED = rx(r"\b(pursuing|enrolled in|working toward|working towards|candidate for|completing)\b[^.;\n]{0,60}\b(ph\.?d|doctora\w+|master'?s?|m\.?s\.?|mba|graduate degree)\b")
YEAR = re.compile(r"\b(20(?:2[5-9]|3[0-2]))\b")
LATER = rx(r"(or later|or after|and later|onwards?|and beyond|or beyond|no earlier|not earlier|minimum|at least|\bafter\b|later than|returning|\+)")
EARLIER = rx(r"(or earlier|or before|no later|not later|\bbefore\b|\bby\b)")
SENTENCE = re.compile(r"[^.\n;•]{0,260}\bgraduat[a-z]*\b[^.\n;•]{0,200}", re.I)

# ---- Location ---------------------------------------------------------------
STATES = "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia|Puerto Rico"
ABBR = "AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC"
US_NAME = rx(rf"\b(united states|u\.s\.a?|usa|us|{STATES})\b|\b(bay area|silicon valley|nyc|sf|los angeles|san francisco|san jose|san diego|austin|seattle|boston|chicago|houston|dallas|denver|atlanta|phoenix|palo alto|mountain view|sunnyvale|santa clara|pittsburgh|philadelphia|detroit"
             r"|long beach|culver city|redwood city|pleasanton|irvine|el segundo|sacramento|oakland|bellevue|hillsboro|boise|lehi|salt lake city|las vegas|honolulu|minneapolis|milwaukee|indianapolis|cincinnati|cleveland|columbus|dayton|akron|des moines|omaha|st\.? louis|kansas city|tulsa|oklahoma city|lubbock|louisville|nashville|charlotte|raleigh|tampa|orlando|miami|huntsville|macon|peachtree city|baltimore|waltham|tarrytown|poughkeepsie|fishkill|schenectady|niskayuna|binghamton|utica|buffalo|mehoopany|spacex site)\b")
US_ABBR = re.compile(rf"(?:^|[\s,\-(])({ABBR})(?=$|[\s,\-)\d])(?! LTD)")
US_EXPLICIT = rx(r"\b(united states|usa)\b|\bu\.s\.")
COUNTRY = rx(r"(?<!new )\b(mexico|england)\b|\b(canada|can|india|china|prc|united kingdom|uk|scotland|ireland|germany|deutschland|france|spain|portugal|italy|netherlands|switzerland|austria|czech\w*|slovakia|slovenia|hungary|romania|bulgaria|serbia|croatia|turkey|t[uü]rkiye|israel|egypt|south africa|nigeria|kenya|morocco|uae|united arab emirates|saudi arabia|qatar|pakistan|bangladesh|sri lanka|singapore|malaysia|indonesia|thailand|viet ?nam|philippines|japan|(south )?korea|taiwan|hong kong|australia|new zealand|brazil|argentina|chile|colombia|costa rica|sweden|denmark|finland|estonia|latvia|lithuania|ukraine|armenia|luxembourg|emea|apac|europe"
             r"|russian? federation|russia|kazakhstan|azerbaijan|tunisia|algeria|ethiopia|ghana|oman|kuwait|bahrain|guyana|ecuador|uruguay|guatemala|honduras|el salvador|dominican republic|trinidad|bahamas|iceland|cyprus|macau|cambodia|nepal|venezuela|bolivia|paraguay|nicaragua|uzbekistan|belarus|moldova|albania|bosnia\w*|montenegro|kosovo|liechtenstein|andorra|iraq|libya|yemen|laos|myanmar|mongolia|brunei|mauritius|rwanda|senegal|uganda|tanzania|zambia|zimbabwe|mozambique|cameroon|namibia|botswana|madagascar|papua new guinea|fiji|tbilisi|baja california|british columbia|alberta|manitoba|saskatchewan|nova scotia|qu[eé]bec)\b")
# Countries that are also U.S. towns (Lebanon, NH; Lake Wales, FL): a state wins,
# unless the country comes last after a place, as in "PA - Panama City, Panama".
TOWNISH = "angola|macedonia|monaco|lebanon|jordan|panama|peru|poland|norway|greece|belgium|wales|malta|cuba|jamaica"
COUNTRY_OR_TOWN = rx(rf"(?<!lake )\b({TOWNISH})\b(?! city)")
ENDS_ABROAD = rx(rf"[^\W\d_]{{3,}}[^,]*,\s*({TOWNISH})$")
# Codes some employers put first or last: "CHN - WUHAN", "Treviso,ITA", "SG.50 Cuscaden Road", "Emmen, NL".
# Two-letter codes that are also states (IN, DE, CO...) are left out; FOREIGN_CITY settles those.
ISO3 = "ARE|ARG|AUS|AUT|BEL|BGR|BRA|CAN|CHE|CHL|CHN|COL|CRI|CZE|DEU|DNK|EGY|ESP|EST|FIN|FRA|GBR|GRC|HKG|HUN|IDN|IND|IRL|ISR|ITA|JPN|KOR|LTU|LUX|LVA|MEX|MYS|NLD|NOR|NZL|PHL|POL|PRT|QAT|ROU|SAU|SGP|SRB|SVK|SVN|SWE|THA|TUN|TUR|TWN|UKR|VNM|ZAF"
ISO2 = "AE|AT|AU|BE|BG|BR|CH|CL|CN|CR|CZ|DK|EG|ES|ET|FI|FR|GB|GR|GY|HK|HU|IE|IT|JP|KR|LU|MX|MY|NL|NZ|PH|PK|PL|PT|QA|RO|RS|SA|SG|SK|TH|TR|TW|UA|UK|VN|ZA"
PROVINCE = "ON|BC|QC|AB|MB|SK|NS|NB|NL|PE|YT"
FOREIGN_CODE = re.compile(rf"^({ISO3})\s*[-.,|:]|[,(]\s*({ISO3})\)?$|^({ISO2})-[A-Z]{{2,3}}-|^CN |[a-z]{{2}}, ?(ON|Ontario)$|^Ontario$"
                          rf"|^CA\W+({PROVINCE})\b|, ?({PROVINCE})$|[A-Za-z]{{3}} (BC|QC|AB)$")
MAYBE_CODE = re.compile(rf"^({ISO2})\s*[-.,|:]|, ?({ISO2}|SE|NO)$")  # "IT - Austin" is a department
# Grouped by country code, because "Bengaluru, IN" is abroad while "Warsaw, IN" and "Geneva, IL" are not.
CITIES = {
    "CA": "toronto|vancouver|montr[eé]al|ottawa|waterloo|calgary|edmonton|mississauga|markham|kitchener|brampton|sarnia|scotford|london",
    "GB": "london|edinburgh|glasgow|stevenage|bristol|wolverhampton|stansted",
    "IE": "dublin|cork",
    "FR": "paris|toulouse|cesson sevigne",
    "DE": "berlin|munich|m[uü]nchen|hamburg|stuttgart|frankfurt|bremen|ulm|donauw[oö]rth|wiesbaden|celle",
    "NL": "amsterdam|eindhoven|rotterdam|the hague|nijmegen|terneuzen|pernis|hengelo|veghel",
    "BE": "brussels|seneffe",
    "CH": "zurich|z[uü]rich|geneva|basel|meyrin|schaffhausen|rotkreuz|adliswil",
    "ES": "madrid|barcelona|valladolid|sant cugat|martos|jijona|mequinenza",
    "PT": "lisbon|moscavide", "IT": "milan|treviso|pozzuoli|rubano|pomezia|gattatico|agrate",
    "PL": "warsaw|krakow|wroclaw|gda[nń]sk|k[eę]trzyn", "CZ": "prague|praha|rakovnik",
    "HU": "budapest", "RO": "bucharest|slatina|prejmer", "BG": "sofia", "RU": "novomoskovsk",
    "SE": "stockholm", "DK": "copenhagen|aalborg", "NO": "oslo", "FI": "helsinki|tampere",
    "IL": "tel aviv|haifa|petah.?tikva|yokneam", "TR": "istanbul|ankara|bal[ıi]kesir",
    "AE": "dubai|abu dhabi", "OM": "muscat", "SA": "riyadh", "AZ": "baku", "AM": "yerevan",
    "EG": "cairo|6th of october", "MA": "casablanca", "TN": "enfidha|ariana",
    "IN": "bengaluru|bangalore|hyderabad|pune|chennai|mumbai|delhi|gurgaon|gurugram|noida|pallavaram",
    "CN": "shanghai|beijing|shenzhen|suzhou|nanjing|wuxi|wuhan|dalian|chengdu|nantong",
    "TW": "hsinchu|taipei", "JP": "tokyo|yokohama|kanagawa", "KR": "seoul", "SG": "seletar|tukang",
    "MY": "penang|kuala lumpur|petaling jaya|selangor", "PH": "manila|makati|taguig", "ID": "jakarta",
    "TH": "bangkok", "VN": "hanoi|ho chi minh|tan uyen", "AU": "sydney|melbourne",
    "BR": "s[aã]o paulo|rio de janeiro|belo horizonte|sorocaba|po[cç]os de caldas|nova lima",
    "MX": "guadalajara|monterrey|tijuana|mexico city|irapuato|cuautitlan|san juan del r[ií]o",
    "CO": "bogot[aá]|medell[ií]n", "AR": "buenos aires", "CL": "santiago", "CR": "alajuela", "PA": "ciudad de panam[aá]",
}
FOREIGN_CITY = {code: rx(rf"\b({names})\b") for code, names in CITIES.items()}


def is_intern(title, kind=""):
    if NOT_INTERN.search(title):
        return False
    return bool(INTERN.search(title) or re.search(r"\bintern", kind or "", re.I))


def strip_html(text):
    text = html.unescape(html.unescape(text or ""))
    text = re.sub(r"(?i)</(p|li|div|h\d|ul|ol|tr)>|<br\s*/?>", "\n", text)
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"[ \t\xa0]+", " ", text)


def place(one):
    """'us', 'foreign' or 'unknown' for a single location string."""
    one = one.replace("_", " ").strip()
    if US_EXPLICIT.search(one):
        return "us"
    if COUNTRY.search(one) or ENDS_ABROAD.search(one) or FOREIGN_CODE.search(one) or re.search(r"[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]", one):
        return "foreign"
    codes = [code for code, names in FOREIGN_CITY.items() if names.search(one)]
    # Next to a foreign city, "OR" and "DE LA" are words, not states ("London OR Brussels").
    abbr = US_ABBR.search(re.sub(r"(?<=[a-z]) OR (?=[A-Z])| DE LA ", " / ", one) if codes else one)
    if US_NAME.search(one) or abbr and abbr[1] not in codes:
        return "us"
    if codes or COUNTRY_OR_TOWN.search(one) or MAYBE_CODE.search(one):
        return "foreign"
    return "us" if abbr else "unknown"


def region(locations):
    named = [x for x in locations if x]
    kinds = {place(x) for x in named}
    if "us" in kinds:
        return "us"
    # Small towns listed after a foreign main location are abroad too, unless one could be remote.
    if named and place(named[0]) == "foreign" and not re.search(r"\b(remote|hybrid|flexible|any|office|virtual)\b", " ".join(named[1:]), re.I):
        return "foreign"
    if "unknown" in kinds or not kinds:
        return "unknown"
    return "foreign"


def terms(text):
    found = []
    for m in re.finditer(r"\b(spring|summer|fall|autumn|winter)\b((?:\s*(?:/|,|&|and|or|-|–)\s*(?:spring|summer|fall|autumn|winter)\b)*)[\s,'’-]*(?:of\s+)?(20\d\d|(?<=['’])\d\d)\b", text, re.I):
        seasons = re.findall(r"spring|summer|fall|autumn|winter", m[0], re.I)
        year = m[3] if len(m[3]) == 4 else "20" + m[3]
        found += [f"{s.title().replace('Autumn', 'Fall')} {year}" for s in seasons]
    for m in re.finditer(r"\b(20\d\d)\s+(spring|summer|fall|autumn|winter)\b", text, re.I):
        found.append(f"{m[2].title().replace('Autumn', 'Fall')} {m[1]}")
    return list(dict.fromkeys(found))


ORDER = {"Winter": 0, "Spring": 1, "Summer": 2, "Fall": 3}


def past(term, today):
    """True when a term has already started. Winter 2027 = Jan 2027."""
    season, year = term.split()
    start = {"Winter": 2, "Spring": 2, "Summer": 7, "Fall": 10}[season]
    return (int(year), start) < (today.year, today.month)


def graduation(text):
    """(ok, sentence). Only says no when the stated years clearly exclude GRAD_YEAR."""
    for m in SENTENCE.finditer(text):
        s = " ".join(m[0].split())
        if re.search(r"high school|graduates? from|recent graduate|not eligible|ineligible|^\W*if you|graduate (degree|program|school)|graduates are", s, re.I):
            continue
        years = [int(y) for y in YEAR.findall(s)]
        if not years:
            continue
        lo, hi = min(years), max(years)
        if hi < GRAD_YEAR and not LATER.search(s):
            return False, s
        if lo > GRAD_YEAR and not EARLIER.search(s):
            return False, s
        return True, s
    return True, ""


FILLER = rx(r"\b(20\d\d|spring|summer|fall|autumn|winter|internships?|interns?|co-?ops?|programs?|general|interest|applications?|undergraduate|student|college|university|early|careers?|talent|opportunit(y|ies)|future|open|pool|season|and|or|the|for|our|us|usa)\b")


def is_open_ended(title):
    """'Summer 2027 Internship/Co-op' names no role, so it may well include engineering."""
    return not re.search(r"[a-z]{2,}", FILLER.sub(" ", title), re.I)


def area_of(title, text=""):
    for name, tier, pat in AREAS:
        if pat.search(title):
            return name, tier
    if re.search(r"\b(engineer(ing)?|technical|technology|stem|r&d)\b", title, re.I):
        # Generic title: let the description pick, if one area clearly dominates.
        if text:
            hits = {n: len(p.findall(text)) for n, t, p in AREAS if t == STRONG}
            best = max(hits, key=hits.get)
            if hits[best] >= 4:
                return best, REALISTIC
        return "General engineering", REALISTIC
    if is_open_ended(title):
        return "Open application", REALISTIC
    return None, None


def title_screen(title, locations):
    """Cheap checks that need no description. Returns a reason, or None to keep."""
    if region(locations) == "foreign":
        return "Outside the US"
    if GRAD_TITLE.search(title) and not UNDERGRAD.search(title):
        return "Graduate students only"
    if re.search(r"\bhigh school\b", title, re.I):
        return "High school program"
    if OTHER_DISCIPLINE.search(title) and not SPECIFIC_EE.search(title):
        return "Different discipline"
    if NON_ENG.search(title) and not ENG_WORD.search(title):
        return "Not an engineering role"
    if area_of(title)[0] is None:
        return "Not an engineering role"
    return None


def classify(job, text, today):
    """Fill in tier/area/term/flags on a job dict; set 'why' when it is filtered."""
    title = job["title"]
    text = strip_html(text)
    in_title = terms(title) or job.pop("list_terms", None) or []
    job.pop("list_terms", None)
    found = in_title or terms(text[:6000])
    upcoming = [t for t in found if not past(t, today)]
    if not found and re.search(rf"\b{today.year + 1}\b", title):
        upcoming = [f"{today.year + 1}"]
    job["term"] = upcoming[:4]
    area, tier = area_of(title, text)
    if tier == REALISTIC and area in ("Software", "ML / data") and SELECTIVE.search(job["company"]):
        tier = LONG
    job["area"], job["tier"] = area or "Other", tier or LONG

    why = title_screen(title, job["loc"])
    if not why and in_title and not upcoming:
        why = f"Past term ({in_title[0]})"
    if not why and text:
        ok, sentence = graduation(text)
        if sentence:
            job["grad"] = sentence[:220]
        if not ok:
            why = "Graduation date doesn't fit"
        elif GRAD_REQUIRED.search(text) and not UNDERGRAD.search(text):
            why = "Graduate students only"
    flags = []
    if re.search(r"\b(active|current) (secret|top secret|ts/sci|security clearance)", text, re.I):
        flags.append("Clearance")
    elif re.search(r"u\.?s\.? citizen|\bITAR\b|security clearance", text, re.I):
        flags.append("US person")
    if flags:
        job["flags"] = flags
    if why:
        job["why"] = why
    return job
