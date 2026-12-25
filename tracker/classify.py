"""Decides whether a posting is an internship, whether it is ruled out, and its tier.

Rule of thumb: only clear mismatches are filtered; everything else is ranked.
Edit the lists here to tune what you see; the ranking itself is in fit.py.
"""
import html
import re
from datetime import date

from .fit import STRONG, text_points, tier_of, title_points

GRAD_YEAR = 2028  # Expected Spring 2028
RULES = 3  # raise this when rules that read descriptions change, so that saved jobs are read again


def rx(p):
    return re.compile(p, re.I)


INTERN = rx(r"\bintern(s|ships?)?\b|\bco-?ops?\b|\bco op\b|\bsummer (analyst|associate|student)\b|\bstudent (trainee|worker|engineer|researcher)\b|\bundergraduate\b")
NOT_INTERN = rx(r"\b(manager|director|recruiter|coordinator|head)( of|,| -)? ((early careers?|university|campus)\b|intern(ship)?s? programs?)|\b(manager|director|head) of intern|\bintern(ship)? (program )?(manager|coordinator|recruiter)\b|\b(co-?op) (bank|store|member|advertising)\b")

# ---- Role areas: first match wins, so order matters. ------------------------
NON_ENG = rx(r"\b(marketing|production (coordinator|assistant)|internal controls?|access control|project controls?|ad sales|sales|account(ing|ant)?|financ(e|ial)|legal|(?<!control )law|paralegal|human resources|hr|people|talent|recruit(ing|ment|er)|communications?( intern)?$|public relations|social media|brand|content|copywrit\w+|journalis\w+|editorial|policy|government (affairs|relations|operations)|tax|audit|treasury|payroll|procurement|sourcing|buyer|supply chain|logistics|warehouse|retail|merchandis\w+|customer (success|service|experience)|member experience|events?|graphic|fashion|interior|ux|ui|user experience|industrial design|product design(er)?|visual design\w*|nurs\w+|pharmac\w+|clinical|medical affairs|patient|therap\w+|social work|teach\w+|(?<!cooperative )education|real estate|insurance|underwrit\w+|actuar\w+|investment|equity|wealth|banking|business (development|operations|analyst|strategy|administration)|strategy|operations? (management|associate)|export compliance|total rewards|environmental health|ehs|safety specialist|chaplain|culinary|hospitality|video|(?<!thin )film|music|photograph\w+|animation|community|philanthropy|administrative)\b")
ENG_WORD = rx(r"\b(engineer(s|ing)?|eng|computer science|software|firmware|developer|embedded|robot\w*|machine learning|data scien\w+|technical)\b")

AREAS = [
    ("Chip design", rx(r"\b(asic|rtl|vlsi|soc|digital (ic|design)|analog|mixed.signal|ic design|physical design|design verification|silicon|circuit design|fpga|serdes|cpu|gpu (arch\w*|design)|computer architecture|chip architecture|dft|layout|mmic|rfic|soi|integrated circuits?|dram|hbm|nand|ssd|datapath|logic design|pic design|ga(as|n)|synthesis and sta|pdk|risc.(v|5)|signal integrity|si/pi|filter design)\b")),
    ("Quant", rx(r"\b(quant(itative)?|trad(er|ing))\b")),
    ("Embedded / firmware", rx(r"\b(embedded|firmware|microcontroller|rtos|device driver|bsp|edge intelligence)\b")),
    ("Controls / GNC", rx(r"(?<!access )(?<!internal )(?<!document )(?<!project )(?<!financial )(?<!inventory )(?<!quality )\b(controls?|gnc|guidance|navigation|flight software|mechatronics?|motor|actuat\w+|autopilot|plc|scada|state estimation|digital twin|flight dynamics)\b(?! (desk|room))")),
    ("Power / energy", rx(r"\b(power(?! (bi|platform|apps)\b)|grid|energy|utility|utilities|substation|transmission|distribution|inverter|battery|batteries|bms|charging|high voltage|relay|(?<!fire )protection engineer\w*|renewables?|solar|nuclear|derms|e.?mobility|electrification|fusion|line (design|construction)|interconnection|capital projects|evs?|zero emissions?|powerpack|wind (farms?|energy|turbines?|development|technician|projects?))\b")),
    ("Robotics / autonomy", rx(r"\b(robot\w*(?! process)|autonom\w+|perception|slam|motion planning|drones?|uas|uav)\b")),
    ("Electrical / hardware", rx(r"\b(electrical|electronics?|hardware|pcb|avionics|instrumentation|sensors?|ece|ee|e/e|ecad|i ?& ?e|electro\w*|printed circuit|harness|signals? (processing|analysis|intelligence)|signals processing|rdt&e|telematics|haptic)\b")),
    ("Test / validation", rx(r"\b(test|validation|verification|hil|hardware.in.(the.)?loop|(?<!site )reliability|v&v|failure analysis|characterization|functional safety)\b")),
    ("Chip product / apps", rx(r"\b(semiconductor|wafer|(nano)?fab(rication)?|(photo)?lithography|euv|duv|yieldstar|prolith|thin film|dry etch|plasma|quantum|metrology|acoustic\w*|lasers?|baw|satcom|optoelectronics|product engineer\w*|yield|photonics?|optic\w*|laser|rf|radio|antenna|signal processing|dsp|wireless|radar|spectrum|6g|cellular|communications? (systems?|engineer\w*))\b")),
    ("ML / data", rx(r"\b(machine learning|deep learning|ml|ai|artificial intelligence|computer vision|nlp|llm|machine (vision|intelligence)|image processing|imaging|foundation models?|inference|data (scien\w+|engineer\w*|analy\w+|analytics|intelligence|transformation|visuali[sz]ation|platform)|agentic|digitali[sz]ation|analytics|reinforcement learning)\b")),
    ("Software", rx(r"\b(software|swe|sde|developer|development engineer|full.?stack|back.?end|front.?end|web|mobile|ios|android|cloud|devops|sre|site reliability|infrastructure|platform|compiler|programm\w+|computer science|cyber\w*|security engineer\w*|information (technology|security|systems)|it|network\w*|simulation|qa|gameplay|applications? (development|security|administrat\w+)|algorithms?|(scientific )?computing|supercomputing|hpc|python|linux|sdet|devsecops|middleware|math libraries|linear algebra|databases?|sysops|telecom\w*|noc|(offensive|enterprise|product) security|security (operations|analyst)|ethical hacking|identity and access|human machine teaming|performance tools|operational analysis)\b")),
    ("Technical product", rx(r"\b(product manage\w+|product manager|technical program|program manage\w+|project manage\w+|tpm|apm)\b")),
    ("Manufacturing / automation", rx(r"\b(manufacturing|automation|process engineer\w*|production|quality|industrial engineer\w*|industrialization|equipment|maintenance( engineer\w*)?|tooling|(continuous|process) improvement|process (development|methods)|smart factory|mes|calibration|new product (introduction|implementation)|npi|ame|product development|plant (intern\w*|optimi[sz]ation)|operation(al|s) excellence|stamping|(?<!business )process intern\w*)\b")),
    ("Field / applications", rx(r"\b(field|applications? engineer\w*|solutions?|sales engineer\w*|commissioning|forward deployed|deployment|support engineer\w*|technical (support|service|sales))\b")),
    ("Systems", rx(r"\b(systems?|mbse|integration|mission|space(craft)?|satellite|ground|launch site|subsystems?|modernization|flight operations|rendezvous)\b")),
    ("Research", rx(r"\b(research\w*|scien(ce|tist)|laboratory|lab|r&d|physics)\b")),
    ("Mechanical / aero", rx(r"\b(mechanical|aero\w*|propulsion|thermal|structur\w+|m?cad|mechanics|mechanisms?|nvh|durability|corrosion|turbine blades|lighting|turbomachinery|fluids?|vehicle|materials?|additive|industrial|combustion|metallurg\w+|finite element|cae|naval architect\w*|plasma)\b")),
]
# A vague "Engineering Intern" takes one of these areas when its description is full of that area's words.
CORE = ("Embedded / firmware", "Controls / GNC", "Power / energy", "Robotics / autonomy", "Electrical / hardware", "Test / validation")
OTHER_DISCIPLINE = rx(r"\b(civil|geotech\w*|chemical|chemist(ry)?|biolog\w+|biomed\w+|biotech\w*|genom\w+|architectural (intern|design\w*|engineer\w*)|landscape architect\w*|construction|surveying|water resources|wastewater|(?<!air )traffic(?! intelligence)|roadway(?! equipment)|bridge|petroleum|reservoir|geolog\w+|environmental(?! (test|sensing))|agricultur\w+|food science|landscap\w+|toxicolog\w+|immunolog\w+)\b")
SPECIFIC_EE = rx(r"\b(electrical|mechanical|grid|ai/ml|firmware|embedded|hardware|software|robot\w*|electronics?|controls engineer\w*|power systems?|machine learning|automation|electric line|sensing|manufacturing engineer\w*)\b")

# Made-up employers that job sites use to try out their own forms. Exact names only, so real firms stay.
FAKE_COMPANIES = {"smart apply test company"}

# ---- Degree and graduation date --------------------------------------------
GRAD_TITLE = rx(r"\b(ph\.?\s?d\.?|doctora\w+|mba|m\.?b\.?a|master'?s|msc?\b|m\.s\.|graduate(?! program)|grad|post.?doc\w*|j\.?d\.?)\b(?!\s*/?\s*undergrad)")
UNDERGRAD = rx(r"\b(undergrad\w*|bachelor'?s?|b\.?s\.?c?|b\.?s\.?/m\.?s|bs/ms|junior|sophomore|rising senior|associate'?s)\b")
GRAD_WORD = rx(r"\b(phd|doctora\w+|master'?s|(?<!to )master|msc?|mba|graduate[- ](degree|program|level|student|engineering)|advanced degree)\b")
UNDER_WORD = rx(r"\b((?<!completion of )undergrad\w*(?!/graduate field)|college/graduate|bachelor\w*|bsc?|ba|bse|bsee|junior|senior|sophomore|associate'?s|four.year|4.year|any level)\b")
WELCOME = rx(r"\b(welcome to apply|encouraged to apply)\b")
SEEKING = rx(r"\b(pursu?ing|working on a (phd|master'?s)|pursuit|enrol\w+|working towards?|studying|stud(y|ies)|students?|candidates?|completing|completion|in progress|minimum|required|must|degree level)\b")
# "Pursuing an MS or PhD in ..." settles it, whatever softer words share the line.
PURSUING_GRAD = rx(r"\b(pursuing|working towards?|towards?|enrolled in)( an?| your| their)? (ms|msee|master'?s?)( degree)?(,? or|/)( an?)? ?phd\b")
GRAD_LINE = rx(r"^\W*(an? )?(ms|msee|master'?s?)( degree)? or( an?)? phd( degree)? (degree )?in\b")
OPTIONAL = rx(r"\b(prefer\w*|plus|desir\w+|ideal\w*|nice to have|bonus|mentor\w*|alongside|work with|equivalent (\w+ )?(experience|record)|also be considered|not required)\b")
# A short line that starts a list of extras, or one that ends it.
EXTRAS = rx(r"^\W*(preferred|desired|nice.to.have|bonus)\b")
HEADING = rx(r"^\W*(required|minimum|basic|education|qualifications|requirements|responsibilities|what|who|about|must)\b")
GRAD_ONLY = rx(r"\b(minimum education( level)?|degree level)\W{0,4}(phd|master)|\bphd students are\b(?! (also |welcome))|\bonly (phd|master'?s|graduate) students")
# Open only to one school's students, to a company's own past interns, or to service members.
CLOSED_TITLE = rx(r"\b(skillbridge|vettech|saudi national|intern conversion|return(ing|ee)? intern\w*|(former|returning) intern\w*|returning to\b.{3,40}|at uiuc|(drexel|northeastern|dayton|cuny|uconn|kettering|purdue|cincinnati)\b.{0,30}\b(co-?op|intern\w*|only)|ud summer|for (current|former)\b.{0,30}\binterns?)\b|\bco-?op\b.{0,12}\b(drexel|northeastern|uiuc)\b|\brising freshmen, sophomores")
CLOSED_TEXT = re.compile(r"(?i:\b(?:EU|European Union) (?:citizenship|citizens? only|passport))|(?i:for|to|only) (?i:current|former|recent|prior|previous|returning)\b[^.\n]{0,40}(?i:interns? only)|(?i:transitioning) (?i:military )?(?i:service members only)"
                         r"|(?i:enrolled|student)[^.\n]{0,110}?\b(?:at|through) (?:the |The )?(?:University of (?!Texas)[A-Z]\w+|(?!The|An?\b|Accredited|American|Texas|College|Four|Any|Your)[A-Z][a-z]+(?: [A-Z][a-z]+)? University\b)")
YEAR = re.compile(r"\b(20(?:2[5-9]|3[0-2]))\b")
LATER = rx(r"(or later|or after|and later|onwards?|and beyond|or beyond|no earlier|not earlier|no sooner|not sooner|minimum|at least|\bafter\b|\b(not|cannot|can.t)\b.{0,25}\b(before|prior to)\b|(?<!no )(?<!not )later than|returning|\+)")
EARLIER = rx(r"(or earlier|or before|or sooner|no later|not later|\bbefore\b|\bby\b)")
# The earliest date is late in GRAD_YEAR, after a spring graduation.
AUTUMN = rx(rf"^(?!.*\b(spring|summer|january|may|june)\b.{{0,15}}{GRAD_YEAR}).*\b(fall|autumn|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)\.? (of )?{GRAD_YEAR}\b")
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
    "DE": "waldkirch|donaueschingen|salzgitter|berlin|munich|m[uü]nchen|hamburg|stuttgart|frankfurt|bremen|ulm|donauw[oö]rth|wiesbaden|celle",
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
    "CN": "shanghai|beijing|shenzhen|suzhou|nanjing|wuxi|wuhan|dalian|chengdu|nantong|dongguan|guangdong",
    "TW": "hsinchu|taipei", "JP": "tokyo|yokohama|kanagawa", "KR": "seoul", "SG": "seletar|tukang",
    "MY": "penang|kuala lumpur|petaling jaya|selangor", "PH": "manila|makati|taguig", "ID": "jakarta",
    "TH": "bangkok", "VN": "hanoi|ho chi minh|tan uyen", "AU": "sydney|melbourne",
    "BR": "s[aã]o paulo|rio de janeiro|belo horizonte|sorocaba|po[cç]os de caldas|nova lima",
    "MX": "nuevo leon|guadalajara|monterrey|tijuana|mexico city|irapuato|cuautitlan|san juan del r[ií]o",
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


MONTH = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec"


def terms(text):
    found = []
    for m in re.finditer(r"\b(spring|summer|fall|autumn|winter)\b((?:\s*(?:/|,|&|and|or|-|–)\s*(?:spring|summer|fall|autumn|winter)\b)*)[\s,'’-]*(?:of\s+)?(20\d\d|(?<=['’])\d\d)\b", text, re.I):
        seasons = re.findall(r"spring|summer|fall|autumn|winter", m[0], re.I)
        year = m[3] if len(m[3]) == 4 else "20" + m[3]
        found += [f"{s.title().replace('Autumn', 'Fall')} {year}" for s in seasons]
    for m in re.finditer(r"\b(20\d\d)\s+(spring|summer|fall|autumn|winter)\b", text, re.I):
        found.append(f"{m[2].title().replace('Autumn', 'Fall')} {m[1]}")
    if not found:  # "January - June 2027", "Jan-Aug 2027"
        for m in re.finditer(rf"\b({MONTH})[a-z]*\.?\s*(?:20\d\d)?\s*(?:-|–|to|through)\s*(?:{MONTH})[a-z]*\.?\s*['’]?((?:20)?\d\d)\b", text, re.I):
            season = {"jan": "Winter", "feb": "Spring", "mar": "Spring", "apr": "Spring", "may": "Summer", "jun": "Summer", "jul": "Summer"}.get(m[1].lower(), "Fall")
            found.append(f"{season} {m[2] if len(m[2]) == 4 else '20' + m[2]}")
    return list(dict.fromkeys(found))


ORDER = {"Winter": 0, "Spring": 1, "Summer": 2, "Fall": 3}


def past(term, today):
    """True when a term has already started. Winter 2027 = Jan 2027."""
    season, year = term.split()
    start = {"Winter": 2, "Spring": 2, "Summer": 7, "Fall": 10}[season]
    return (int(year), start) < (today.year, today.month)


def graduation(text):
    """(ok, sentence). Only says no when the stated years clearly exclude GRAD_YEAR."""
    text = re.sub(r"\b(20[23]) (\d)\b", r"\1\2", text)  # "May 202 8"
    for m in SENTENCE.finditer(text):
        s = " ".join(m[0].split())
        if not re.search("(?<!under)graduat", re.sub(r"(?i)graduate( or | and |/)?(graduate)?[ -](degree|program|school|student|level)", "", s), re.I):
            continue  # "an undergraduate degree" sets no date, but "a graduate degree, graduating in 2027" does
        if re.search(r"high school|graduates? from|recent graduate|not eligible|ineligible|^\W*if you|graduates are|rising graduate|(internship or|full-time) graduate|enrolled or recently|encouraged to apply|s rate\b|including|(will|would) not have|if (you|graduating)|are (also )?welcome|also be considered|\bor (has |have |will have )?graduated\b|(prior to|upon|after) graduation (within|for)|20\d\d graduation year preferred|20\d\d preferred|available (to|20)|graduates for|best companies|pay rate|\$\d", s, re.I):
            continue
        years = [int(y) for y in YEAR.findall(s)]
        if not years:
            continue
        lo, hi = min(years), max(years)
        if lo == GRAD_YEAR and AUTUMN.search(s) and (hi > lo or LATER.search(s)) and not EARLIER.search(s):
            return False, s  # "between fall 2028 and spring 2030"
        if hi < GRAD_YEAR and not LATER.search(s):
            return False, s
        if lo > GRAD_YEAR and not EARLIER.search(s):
            return False, s
        return True, s
    return True, ""


FILLER = rx(r"\b(20\d\d|spring|summer|fall|autumn|winter|internships?|interns?|co-?ops?|programs?|general|interest|positions?|roles?|term|various|multiple|teams?|locations?|all|disciplines?|majors?|opportunit(y|ies)|assessed|rotational|based|tech|technologist|innovation|services?|month|submission|resume|information|applications?|undergraduate|student|college|university|early|careers?|talent|opportunit(y|ies)|future|open|pool|bachelor\W?s?|pays?|hour|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|cooperative|education|career|fair|applicant|inquir(y|ies)|departments?|fast|track|pipeline|graduate|new|season|and|or|the|for|our|us|usa)\b")


def is_open_ended(title, company="", locations=()):
    """'Summer 2027 Internship/Co-op' names no role, so it may well include engineering.
    Neither does '2027 Summer Intern - Bland, VA' or a title that adds only the company's name."""
    known = re.findall(r"[a-z]+", " ".join([company, *locations, ABBR.replace("|", " ")]).lower())
    return all(w.lower() in known for w in re.findall(r"[a-z]{2,}", FILLER.sub(" ", title), re.I))


def area_of(title, text="", company="", locations=()):
    for name, pat in AREAS:
        if pat.search(title):
            return name
    if re.search(r"\b(engin\w*eer(s|ing)?|engneer(ing)?|eng|technical|technology|stem|r&d)\b", title, re.I):
        # Generic title: let the description pick, if one area clearly dominates.
        if text:
            hits = {n: len(p.findall(text)) for n, p in AREAS if n in CORE}
            best = max(hits, key=hits.get)
            if hits[best] >= 4:
                return best
        return "General engineering"
    if is_open_ended(title, company, locations):
        return "Open application"
    return None


def graduate_only(text):
    """True when a line asks for a master's or PhD and no line asks for less."""
    text = re.sub(r"(?i)\bph\.? ?d\b\.?", "PhD", text)
    text = re.sub(r"\b([BM])\.\s?(S|A)(c\b)?\b\.?(c\b\.?)?", r"\1\2", text)
    text = re.sub(r"(?i)\b(MS|Microsoft) (office|word|excel|project|teams|power ?point|access|visio|outlook|365|suite|sql|windows)\b|\([^()\n]*prefer[^()\n]*\)", " ", text)
    if GRAD_ONLY.search(text):
        return True
    if re.search(r"(?im)^[^\w\n]*bachelor'?s?( degree)? in:", text):
        return False
    found = extras = False
    for line in re.split(r"[\n•;]|(?<=[a-z)])(?<!e\.g)\.\s", text):
        if len(line) < 60 and (EXTRAS.search(line) or HEADING.search(line)):
            extras = bool(EXTRAS.search(line))
        if re.search(r"(?i)program is designed for college students", line):
            continue  # the same opening on every posting, whatever the role asks for
        if not extras and (PURSUING_GRAD.search(line) or GRAD_LINE.search(line) and not OPTIONAL.search(line)):
            found = True
        if len(line) > 600 or "$" in line or not (SEEKING.search(line) or WELCOME.search(line)):
            continue
        if UNDER_WORD.search(line):
            return False
        found = found or not extras and bool(GRAD_WORD.search(line)) and not OPTIONAL.search(line)
    return found


def title_screen(title, locations, company=""):
    """Cheap checks that need no description. Returns a reason, or None to keep."""
    if company.strip().lower() in FAKE_COMPANIES:
        return "Fake listing"
    if region(locations) == "foreign":
        return "Outside the US"
    if any(re.search(r"\bMS\b|Mississippi", x) for x in locations):  # "Canton, MS" is no degree
        title = re.sub(r",? MS\b", " ", title)
    title = re.sub(r"(?i:(?<!intern)(?<!internship)(?<!op)), MS\b(?=$| ?[-(])", " ", title)
    # "Internship or Graduate" and "Intern & New Graduate" are open to interns.
    degree = re.sub(r"(?i)\b(intern(ship)?s?) ?(or|and|&|/) ?(new )?grad(uate)?s?\b(?! (student|degree))", r"\1", title)
    if GRAD_TITLE.search(degree) and not UNDERGRAD.search(title):
        return "Graduate students only"
    if re.search(r"\bhigh school\b", title, re.I):
        return "High school program"
    if CLOSED_TITLE.search(title):
        return "Not open to all students"
    if OTHER_DISCIPLINE.search(title) and not SPECIFIC_EE.search(title):
        return "Different discipline"
    if NON_ENG.search(title) and not ENG_WORD.search(title):
        return "Not an engineering role"
    if area_of(title, "", company, locations) is None:
        return "Not an engineering role"
    return None


def list_term(term, posted):
    """A list's term, corrected: 'Winter 2026' on a job posted in autumn 2026 means January 2027,
    and a term that had begun before the job was posted is a mistake."""
    season, year = term.split()
    if not posted:
        return term
    fixed = winter(term, posted)
    return None if fixed == term and past(term, date.fromisoformat(posted)) else fixed


def winter(term, posted):
    """'Winter 2026' or 'Winter 2026-27' on a job posted in autumn 2026 is the winter that starts 2027."""
    season, year = term.split()
    if posted and season == "Winter" and posted[:4] == year and int(posted[5:7]) >= 7:
        return f"Winter {int(year) + 1}"
    return term


def classify(job, text, today):
    """Fill in tier/fit/area/term/flags on a job dict; set 'why' when it is filtered."""
    title = job["title"]
    text = strip_html(text)
    listed = [t for t in (list_term(t, job.get("posted")) for t in job.pop("list_terms", None) or []) if t]
    in_title = [winter(t, job.get("posted")) for t in terms(title)] or listed
    found = in_title or terms(SENTENCE.sub(" ", text[:6000]))  # a graduation date is not a term
    upcoming = [t for t in found if not past(t, today)]
    if not found and re.search(rf"\b{today.year + 1}\b", title):
        upcoming = [f"{today.year + 1}"]
    job["term"] = upcoming[:4]
    job["area"] = area_of(title, text, job["company"], job["loc"]) or "Other"
    job["tx"] = text_points(text)
    rank(job)

    why = title_screen(title, job["loc"], job["company"])
    if not why and in_title and not upcoming:
        why = f"Past term ({in_title[0]})"
    if not why and text:
        ok, sentence = graduation(text)
        if sentence:
            job["grad"] = sentence[:220]
        if not ok:
            why = "Graduation date doesn't fit"
        elif graduate_only(text):
            why = "Graduate students only"
        elif CLOSED_TEXT.search(text):
            why = "Not open to all students"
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


def rank(job):
    """Set the points and tier; 'tx' keeps what the description was worth, since it isn't saved."""
    fit = title_points(job["title"], job["company"], job["area"]) + job.get("tx", 0)
    if fit > STRONG:  # squeeze the top, or the very best would all tie at 100
        fit = STRONG + (fit - STRONG) // 4
    job["fit"] = max(0, min(100, fit))
    job["tier"] = tier_of(job["fit"])
