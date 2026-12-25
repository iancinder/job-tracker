"""Decides whether a posting is an internship, whether it is ruled out, and its tier.

Rule of thumb: only clear mismatches are filtered; everything else is ranked.
Edit the lists here to tune what you see; the ranking itself is in fit.py.
"""
import html
import re
from datetime import date, datetime

from .fit import STRONG, text_points, tier_of, title_points

GRAD_YEAR = 2028  # Expected Spring 2028
RULES = 4  # raise this when rules that read descriptions change, so that saved jobs are read again


def rx(p):
    return re.compile(p, re.I)


INTERN = rx(r"\bintern(s|ships?)?\b|\bco-?ops?\b|\bco op\b|\bsummer (analyst|associate|student)\b|\bstudent (trainee|worker|engineer|researcher)\b|\bundergraduate\b")
NOT_INTERN = rx(r"\b(manager|director|recruiter|coordinator|head)( of|,| -)? ((early careers?|university|campus)\b|intern(ship)?s? programs?)|\b(manager|director|head) of intern|\bintern(ship)? (program )?(manager|coordinator|recruiter)\b|\b(co-?op) (bank|store|member|advertising)\b")

# ---- Role areas: first match wins, so order matters. ------------------------
NON_ENG = rx(r"\b(marketing|seo|economic research|localization production|(?<!nuclear )(?<!system )(?<!functional )safety intern\w*|production (coordinator|assistant)|internal controls?|access control|project controls?|ad sales|sales|account(ing|ant)?|financ(e|ial)|legal|(?<!control )law|paralegal|human resources|(?<!/)hr|people|(?<!early )(?<!emerging )talent(?! (pool|community|network|pipeline|program))|recruit(ing|ment|er)|communications?( intern)?$|public relations|social media|brand|content|copywrit\w+|journalis\w+|editorial|policy(?! learning)|government (affairs|relations|operations)|tax|audit|treasury|payroll|procurement|sourcing|buyer|supply chain|logistics|warehouse|retail|merchandis\w+|customer (success|service|experience)|member experience|events?|graphic|fashion|interior|ux|ui|user experience|industrial design|product design(er)?|visual design\w*|nurs\w+|pharmac\w+|clinical|medical affairs|patient|therap\w+|social work|teach\w+|(?<!cooperative )education|real estate|insurance|underwrit\w+|actuar\w+|investment|equity|wealth|banking|business (development|operations|analyst|strategy|administration)|strategy|operations? (management|managers?|associate)|export compliance|total rewards|environmental health|ehs|safety specialist|chaplain|culinary|hospitality|video|(?<!thin )(?<!thin-)film|music|photograph\w+|animation|community|philanthropy|administrative|distribution cent(er|re)|(institutional|intermediary) distribution|loss prevention|model risk|materials? (planning|planner|management|control(ler)?|handling|flow)|refugee|youth|child|animal|zebrafish|football|sports science|(news|podcast|media|post|show|seed|field|sports)[ /-]?production|library science|neurology|psychiatry|sleep medicine)\b")
ENG_WORD = rx(r"\b(engineer(s|ing)?|eng|software|firmware|developer|programmer|embedded|robot\w*|machine learning|data (scien\w+|architect\w*)|computer science|algorithms?|technical(?! accounting)|(?<!ux )quant(itative)? (trad\w+|research\w*|develop\w*)|it (application|systems?|support)|information systems)\b")

AREAS = [
    ("Chip design", rx(r"\b(asic|rtl|vlsi|soc|digital (ic|design)|analog|mixed.signal|ic design|physical design|design verification|silicon|circuit design|fpga|serdes|cpu|gpu (arch\w*|design)|computer architecture|chip architecture|dft|layout|mmic|rfic|soi|integrated circuits?|dram|hbm|nand|ssd|datapath|synthesis and sta|pdk|risc.(v|5)|signal integrity|si/pi|filter design|logic design|clock design|package architect|pic design|ga(as|n)|device model+ing|sige|iii.v|dv|(advanced|chip) packag\w+)\b")),
    ("Quant", rx(r"\b(quants?|quantitative|trad(er|ing))\b")),
    ("Embedded / firmware", rx(r"\b(embedded|firmware|microcontroller|rtos|device driver|bsp|edge intelligence)\b")),
    ("Controls / GNC", rx(r"(?<!access )(?<!internal )(?<!document )(?<!project )(?<!financial )(?<!inventory )(?<!quality )\b(controls?|gnc|guidance|navigation|flight software|mechatronics?|motor|actuat\w+|autopilot|plc|scada|state estimation|digital twin|flight dynamics)\b(?! (desk|room))")),
    ("Power / energy", rx(r"\b(power(?! (bi|platform|apps)\b)|grid|energy|utility|utilities|substation|transmission|distribution|inverter|battery|batteries|bms|charging|high voltage|relay|(?<!fire )protection engineer\w*|renewables?|solar|nuclear|derms|e.?mobility|electrification|fusion|line (design|construction)|interconnection|capital projects|evs?|zero emissions?|powerpack|wind (farms?|energy|turbines?|development|technician|projects?)|hydropower|mep)\b")),
    ("Robotics / autonomy", rx(r"\b(robot\w*(?! process)|autonom\w+|perception|slam|motion planning|drones?|uas|uav|humanoids?|dexterous|manipulation|automated driving)\b")),
    ("Electrical / hardware", rx(r"\b(electrical|electronics?|hardware|pcb|avionics|instrumentation|sensors?|ece|ee|e/e|electro\w*|printed circuit|harness|signals? (processing|analysis|intelligence)|signals processing|rdt&e|telematics|haptic|ecad|spectrum dominance|e.?paper|neuroengineer\w*|i ?& ?e|audio|data ?cent(er|re))\b")),
    ("Test / validation", rx(r"\b(test|validation|verification|hil|hardware.in.(the.)?loop|(?<!site )reliability|v&v|failure analysis|characterization|functional safety|ate)\b")),
    ("Chip product / apps", rx(r"\b(semiconductor|wafer|(nano)?fab(rication)?|(photo)?lithography|euv|duv|yieldstar|prolith|thin.films?|dry etch|plasma|quantum|metrology|acoustic\w*|lasers?|baw|satcom|optoelectronics|product engineer\w*|yield|photonics?|optic\w*|laser|rf|radio|antenna|signal processing|dsp|wireless|radar|communications? (systems?|engineer\w*)|spectrum|cellular|5g|6g|ion source|product (applications|line(?! manage)))\b")),
    ("ML / data", rx(r"\b(machine learning|deep learning|ml|ai|artificial intelligence|computer vision|nlp|llm|machine (vision|intelligence)|image processing|imaging|foundation models?|inference|data (scien\w+|engineer\w*|analy\w+|analytics)|analytics|reinforcement learning|agentic|generative|world models?|super ?intelligence|(?<!master )data(?! (entry|privacy|governance|steward\w*|collection|storytelling|integrity|investigations|risk|center|centre|lifecycle))|uncertainty quantification)\b")),
    ("Software", rx(r"\b(software|swe|sde|developer|development engineer|full.?stack|back.?end|front.?end|web|mobile|ios|android|cloud|devops|sre|site reliability|infrastructure|platform|compiler|programm\w+|computer science|cyber\w*|security engineer\w*|information (technology|security|systems)|it|network\w*|simulations?|qa|gameplay|applications? (development|security|administrat\w+)|algorithms?|(scientific )?computing|supercomputing|hpc|python|linux|sdet|devsecops|middleware|math libraries|databases?|sysops|telecom\w*|noc|(offensive|enterprise|product) security|security (operations|analyst)|ethical hacking|identity and access|human machine teaming|performance tools|operational analysis|sharepoint|oracle|servicenow|goldengate|iam|identi[ft]y (management|(&|and) access)|csoc|(?<!corporate )(?<!physical )(?<!global )(?<!aviation )security (intern\w*|vulnerability)|desktop (support|operations)|end.user (services|support|computing)|uat|agile|observability|xr team|vr development|enterprise architect\w*|information services|digital (services|transformation|innovation|technolog\w+|connectivity|interns|co-?op)|digitali[sz]ation|linear algebra|host tools|threat intelligence|math device|libraries)\b")),
    ("Technical product", rx(r"\b(product manage\w+|product manager|technical program|program manage\w+|project manage\w+|tpm|apm)\b")),
    ("Manufacturing / automation", rx(r"\b(manufacturing|automation|process engineer\w*|production|quality|industrial engineer\w*|industrialization|equipment|maintenance( engineer\w*)?|tooling|(continuous|process) improvement|process (development|methods)|smart factory|mes|calibration|new product (introduction|implementation)|npi|ame|product development|operation(al|s) excellence|stamping|(?<!portfolio )(?<!liquidity )(?<!partner )(?<!commercial )optimization|(?<!business )process (intern\w*|co-?op|technician)|plant (intern\w*|co-?op|optimi[sz]ation)|advanced product development|tuning)\b")),
    ("Field / applications", rx(r"\b(field|applications? engineer\w*|solutions?|sales engineer\w*|commissioning|forward deployed|deployment|support engineer\w*|technical (support|service|sales))\b")),
    ("Systems", rx(r"\b(systems?|integration|mission|space(craft)?|satellite|ground|launch site|subsystems?|modernization|flight operations|rendezvous|mbse|eadsim|human factors|safety analysis|probabilistic)\b")),
    ("Research", rx(r"\b(research\w*|scien(ce|tist)|laboratory|lab|r&d|physics)\b")),
    ("Mechanical / aero", rx(r"\b(mechanical|aero\w*|propulsion|thermal|structur\w+|m?cad|mechanics|mechanisms?|nvh|durability|corrosion|lighting|turbomachinery|fluids?|vehicle|materials?|additive|industrial|combustion|metallurg\w+|finite element|cae|naval architect\w*|plasma|flight (dynamics|sciences)|stress|damage tolerance|gas dynamics|turbines?|powertrain|powerpack|drivability|fuel economy|computational (mechanics|design\w*)|comsol|cfd|dynamic environments|thermostruct\w+|hvac(?! tech))\b")),
]
# A vague "Engineering Intern" takes one of these areas when its description is full of that area's words.
CORE = ("Embedded / firmware", "Controls / GNC", "Power / energy", "Robotics / autonomy", "Electrical / hardware", "Test / validation")
OTHER_DISCIPLINE = rx(r"\b(civil|geotech\w*|chemical|chemist(ry)?|biolog\w+|biomed\w+(?! engineer)|biotech\w*|genom\w+|architectural (intern|design\w*|engineer\w*)|landscape architect\w*|construction|surveying|water resources|wastewater|(?<!air )traffic(?! intelligence)|roadway(?! equipment)|bridge|petroleum|reservoir|geolog\w+|environmental(?! (test|sensing))|agricultur\w+|food science|landscap\w+|toxicolog\w+|immunolog\w+)\b")
SPECIFIC_EE = rx(r"\b(electrical|mechanical|grid|firmware|embedded|hardware|software|robot\w*|ai|ml|data scien\w+|electronics?|equipment|controls engineer\w*|power systems?|machine learning|automation|electric line|sensing|manufacturing engineer\w*)\b")

# Made-up employers that job sites use to try out their own forms. Exact names only, so real firms stay.
FAKE_COMPANIES = {"smart apply test company"}

# ---- Degree and graduation date --------------------------------------------
GRAD_TITLE = rx(r"\b(post.undergraduate|ph\.?\s?d\.?|doctora\w+|mba|m\.?b\.?a|master'?s|msc?\b|m\.s\.|graduate(?! program)|grad|post.?doc\w*|j\.?d\.?)\b(?!\s*/?\s*undergrad)")
UNDERGRAD = rx(r"\b(undergrad\w*|bachelor'?s?|b\.?s\.?c?|b\.?s\.?/m\.?s|bs/ms|junior|sophomore|rising senior|associate'?s)\b")
GRAD_WORD = rx(r"\b(phd|doctora\w+|master'?s|(?<!to )master|msc?(?! (office|consultants|excel|word|project|teams))|mba|graduate[- ](degree|program|level|student|engineering)|advanced degree)\b")
UNDER_WORD = rx(r"\b((?<!completion of )undergrad\w*(?!/graduate field)|bachelor\w*|baccalaureate|bsc?|ba|bse|bsee|juniors?|seniors?(?! (engineer|structural|design|staff|leader|manage|it\b|vice|level|team))|sophomores?|associate'?s|four.year|4.year|any level|college[/ ](or )?graduate student)\b")
# "Pursuing an MS or PhD in ..." settles it, whatever softer words share the line.
PURSUING_GRAD = rx(r"\b(pursuing|working towards?|towards?|enrolled in)( an?| your| their)? (ms|msee|master'?s?)( degree)?(,? or|/)( an?)? ?phd\b")
GRAD_LINE = rx(r"^\W*(an? )?(ms|msee|master'?s?)( degree)? or( an?)? phd( degree)? (degree )?in\b")
WELCOME = rx(r"\b(welcome to apply|encouraged to apply)\b")
SEEKING = rx(r"\b(candidate for|achieve|pursu?ing|working on a (phd|master'?s)|pursuit|enrol\w+|working towards?|studying|stud(y|ies)|students?|candidates?|completing|completion|in progress|minimum|required|must|degree level)\b")
OPTIONAL = rx(r"\b(prefer\w*|plus|desir\w+|ideal\w*|nice to have|bonus|mentor\w*|alongside|work with|equivalent (\w+ )?(experience|record)|also be considered|not required)\b")
# A short line that starts a list of extras, or one that ends it.
EXTRAS = rx(r"^\W*(preferred|desired|nice.to.have|bonus)\b")
HEADING = rx(r"^\W*(required|minimum|basic|education|qualifications|requirements|responsibilities|what|who|about|must)\b")
GRAD_ONLY = rx(r"\bcandidate for an? master\W?s or phd|\bpursuing an? phd or equivalent|\bmust be (currently )?enrolled in an? graduate program\b(?! or (an? )?under)|\b(minimum education( level)?|degree level)\W{0,4}(phd|master)|\bphd students are\b(?! (also |welcome))|\bonly (phd|master'?s|graduate) students")
# Open only to one school's students, to a company's own past interns, or to service members.
CLOSED_TITLE = rx(r"\b(skillbridge|vettech|saudi national|intern conversion|(former|return(ing|ee)?) intern\w*|at uiuc|(drexel|northeastern|dayton|cuny|uconn|kettering|purdue|cincinnati)\b.{0,30}\b(co-?op|intern\w*|only)|2-? ?year degree only|ud summer|for (current|former)\b.{0,30}\binterns?)\b|\bco-?op\b.{0,12}\b(drexel|northeastern|uiuc)\b|\brising freshmen, sophomores|\breturning to\b.{3,40}")
CLOSED_TEXT = re.compile(r"(?i:\b(?:EU|European Union) (?:citizenship|citizens? only|passport))|(?i:only post-graduate candidates will be considered|4-year university local to|attending a local 2-year|\bprograms? at johnson college)|(?i:for|to|only) (?i:current|former|recent|prior|previous|returning)\b[^.\n]{0,40}(?i:interns? only)|(?i:transitioning) (?i:military )?(?i:service members only)"
                         r"|(?i:enrolled|student)[^.\n]{0,110}?\b(?:at|through) (?:the |The )?(?:University of (?!Texas)[A-Z]\w+|(?!The|An?\b|Accredited|American|Texas|College|Four|Any|Your)[A-Z][a-z]+(?: [A-Z][a-z]+)? University\b)")
YEAR = re.compile(r"\b(20(?:2[5-9]|3[0-2]))\b")
LATER = rx(r"(\b(not|cannot|can.t)\b.{0,25}\b(before|prior to)\b|or later|or after|and later|onwards?|and beyond|or beyond|no earlier|not earlier|no sooner|not sooner|minimum|at least|\bafter\b|(?<!no )(?<!not )later than|returning|\+)")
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
FOREIGN_CODE = re.compile(rf"^({ISO3})\s*[-.,|:]|[,(]\s*({ISO3})\)?$|^({ISO2})-[A-Z]{{2,3}}-|^CN |[a-z]{{2}}, ?(ON|Ontario)( \(CA\))?$|^Ontario$"
                          rf"|^CA\W+({PROVINCE})\b|, ?({PROVINCE})$|[A-Za-z]{{3}} (BC|QC|AB)$")
MAYBE_CODE = re.compile(rf"^({ISO2})\s*[-.,|:]|, ?({ISO2}|SE|NO)$")  # "IT - Austin" is a department
# Grouped by country code, because "Bengaluru, IN" is abroad while "Warsaw, IN" and "Geneva, IL" are not.
CITIES = {
    "CA": "toronto|vancouver|montr[eé]al|ottawa|waterloo|calgary|edmonton|mississauga|markham|kitchener|brampton|sarnia|scotford|london",
    "GB": "london|edinburgh|glasgow|stevenage|bristol|wolverhampton|stansted",
    "IE": "dublin|cork",
    "FR": "paris|toulouse|cesson sevigne",
    "DE": "berlin|freiburg|munich|m[uü]nchen|hamburg|stuttgart|frankfurt|bremen|ulm|donauw[oö]rth|wiesbaden|celle|salzgitter|waldkirch|donaueschingen|niedersachsen|crailsheim",
    "NL": "amsterdam(?! ave)|eindhoven|rotterdam|the hague|nijmegen|terneuzen|pernis|hengelo|veghel",
    "BE": "brussels|seneffe",
    "CH": "zurich|z[uü]rich|geneva|basel|meyrin|schaffhausen|rotkreuz|adliswil",
    "ES": "madrid|barcelona|valladolid|sant cugat|martos|jijona|mequinenza",
    "PT": "lisbon|moscavide", "IT": "milan|treviso|pozzuoli|rubano|pomezia|gattatico|agrate",
    "PL": "warsaw|krakow|wroclaw|gda[nń]sk|k[eę]trzyn", "CZ": "prague|praha|rakovnik",
    "HU": "budapest", "RO": "bucharest|slatina|prejmer", "BG": "sofia", "RU": "novomoskovsk",
    "SE": "stockholm", "DK": "copenhagen|aalborg", "NO": "oslo", "FI": "helsinki|tampere", "IS": "reykjav[ií]k",
    "IL": "tel aviv|haifa|petah.?tikva|yokneam", "TR": "istanbul|ankara|bal[ıi]kesir",
    "AE": "dubai|abu dhabi", "OM": "muscat", "SA": "riyadh", "AZ": "baku", "AM": "yerevan",
    "EG": "cairo|6th of october", "MA": "casablanca", "TN": "enfidha|ariana",
    "IN": "bengaluru|bangalore|hyderabad|pune|chennai|mumbai|delhi|gurgaon|gurugram|noida|pallavaram",
    "CN": "guangdong|dongguan|zhuhai|shanghai|beijing|shenzhen|suzhou|nanjing|wuxi|wuhan|dalian|chengdu|nantong",
    "TW": "hsinchu|taipei", "JP": "tokyo|yokohama|kanagawa", "KR": "seoul", "SG": "seletar|tukang",
    "MY": "penang|kuala lumpur|petaling jaya|selangor", "PH": "manila|makati|taguig", "ID": "jakarta",
    "TH": "bangkok", "VN": "hanoi|ho chi minh|tan uyen", "AU": "sydney|melbourne",
    "BR": "s[aã]o paulo|rio de janeiro|belo horizonte|sorocaba|po[cç]os de caldas|nova lima",
    "MX": "nuevo le[oó]n|guadalajara|monterrey|tijuana|mexico city|irapuato|cuautitlan|san juan del r[ií]o",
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


SEASON = "spring|summer|fall|autumn|winter"
MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()
_MON = r"\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[a-zA-Z]{0,6}\.?"
_DAY = r"(?:[ ]?\d{1,2}(?:[ ]?(?:st|nd|rd|th))?(?!\d))?"
_YEAR = r"(?:(?:[ ]?,?[ ]?(?:of[ ])?|[ ]?[-/][ ]?)(20\d\d)\b|[ ]?['’](\d\d)\b)"
_TO = r",?[ ]?(?:-|–|—|\bto\b|\bthrough\b|\bthru\b|\buntil\b|\btill\b|,? ?and (?:will )?(?:end\w*|run\w* through))[ ]?(?:in |on |the end of )?(?:(?:[Ll]ate|[Mm]id|[Ee]arly)[- ])?"
SPAN = re.compile(rf"{_MON}{_DAY}{_YEAR}?{_TO}{_MON}{_DAY}{_YEAR}?")
DATE = re.compile(rf"{_MON}{_DAY}(?:,? (?:or|and|/) {_MON}{_DAY})?{_YEAR}")
DIGITS = re.compile(r"\b(\d{1,2})/\d{1,2}/(20\d\d)\b")
STARTS = rx(r"\b(start\w*|begin\w*|commenc\w+|kick.?off|first term|from|join us in|available|internship:|program dates?)\b")
# Dates in these lines are about something else: graduating, enrolling, a later full-time job, pay, or applying.
OTHER_DATES = rx(r"(?<!under)graduat|enrol|full.time (employment|job|hire|position|role|offer|opportunit)|credit|class of|pay (rate|range)|salary|effective|\bappl(y|ied|ications?)\b|deadline|clos(es|ing)|recruit(ing|ment)|interview|posted|\be\.g\.|founded|established|return offer|high school|\baward")
SUMMER_JOB = rx(r"\bsummer (?:[\w/&-]+ ){0,3}?(intern(ship)?s?|co-?ops?|program|term|session|experience|position)\b|\b(this|the|next|during|for|over|throughout) summer\b|\binternship[^.\n]{0,40}\bin summer\b")
OTHER_SEASON = rx(r"\b(spring|fall|autumn|winter)\b[^.\n]{0,30}\b(intern(ship)?s?|co-?ops?|terms?|sessions?|semesters?|quarters?)\b|\b(spring|fall|autumn|winter)[ ,/]+(and |or |& )?summer\b|\bsummer[ ,/]+(and |or |& )?(spring|fall|autumn|winter)\b|\byear.round\b")


def season_of(month):
    return "Winter" if month in (1, 12) else "Spring" if month < 5 else "Summer" if month < 8 else "Fall"


def term_of(month, year):
    """Winter 2027 means a January 2027 start, and a December one counts towards it."""
    return f"{season_of(month)} {year + (month == 12)}"


def full(year):
    return int(year) if len(year) == 4 else 2000 + int(year)


def spans(text, when=None):
    """Terms from 'June - December 2027', and from 'June to August' too when `when` says how to guess the year."""
    found = []
    for m in SPAN.finditer(text):
        first, last = (MONTHS.index(m[i].lower()) + 1 for i in (1, 4))
        year = m[2] or m[3] or m[5] or m[6]
        if first == last or not (year or when):
            continue
        if year:
            year = full(year) - (last < first and not (m[2] or m[3]))
        else:
            year = when.year + (first <= when.month)
        found.append(term_of(first, year))
        if 5 <= first <= 7 and (last >= 11 or last < 4):  # a co-op from June to December fills both
            found.append(f"Fall {year}")
    return found


def terms(text):
    """Terms that a text names with their year."""
    found = []
    text = re.sub(rf"(?i)\b({SEASON})(?=(20)?\d\d\b)", r"\1 ", text)  # "Summer2027"
    text = re.sub(rf"(?i)\bwinter (20\d\d) ?[-–/] ?(20)?(\d\d)\b", r"winter 20\3", text)
    for m in re.finditer(rf"\b({SEASON})\b((?:\s*(?:/|,|&|and|or|-|–)\s*(?:(?:and|or|and/or)\s+)?(?:{SEASON})\b)*)[\s,'’-]*(?:of\s+)?(20\d\d|(?<=['’])\d\d|\d\d(?=['’)]))(?!\d)", text, re.I):
        seasons = re.findall(SEASON, m[0], re.I)
        found += [f"{s.title().replace('Autumn', 'Fall')} {full(m[3])}" for s in seasons]
    for m in re.finditer(rf"\b(20\d\d)\s+({SEASON})\b(?!\s*(?:20\d\d|/))", text, re.I):
        found.append(f"{m[2].title().replace('Autumn', 'Fall')} {m[1]}")
    return list(dict.fromkeys(found or spans(text)))


def next_term(season, when):
    """The first such term to start after a day, for 'Summer Intern' with no year."""
    start = {"Winter": 1, "Spring": 2, "Summer": 6, "Fall": 9}[season]
    return f"{season} {when.year + (when.month >= start)}"


def title_terms(title, when):
    """As terms(), and for 'Summer Internship 2027', '2027 January Co-op' and, without a year, 'Summer Intern'."""
    found = terms(title)
    years = set(re.findall(r"\b20\d\d\b", title))
    if not found and len(years) < 2:
        year = int(min(years)) if years else None
        seasons = [s.title().replace("Autumn", "Fall") for s in re.findall(rf"\b({SEASON})\b", title, re.I)]
        found = [f"{s} {year}" if year else next_term(s, when) for s in seasons]
        if not found and year:
            found = [term_of(MONTHS.index(m.lower()) + 1, year) for m in re.findall(_MON, title)]
        found = found or spans(title, when)
    # "Winter 2026" on a job posted in autumn 2026 means January 2027.
    return list(dict.fromkeys(f"Winter {when.year + 1}" if t == f"Winter {when.year}" and when.month >= 7 else t for t in found))


def text_terms(text, when):
    """Terms from a description: named with a year, else from its dates, else a plain 'summer internship'."""
    lines = [x for x in re.split(r"[\n•;]|(?<=[a-z)\d])\.\s", text[:12000]) if len(x) < 1200]
    plain = [x for x in lines if not OTHER_DATES.search(x)]
    named = re.compile(rf"(?i)\b(?:{SEASON})\W+20\d\d\W+(?:[\w-]+ ){{0,3}}?(?:intern|co-?op|program|term|session)|\bfor summer 20\d\d\b")
    found = [t for x in plain for t in terms(x)]
    found = found or [t for x in lines for m in named.finditer(x) for t in terms(m[0])]
    if not found:
        for x in plain:
            for m in STARTS.finditer(x):
                near = x[m.start():m.end() + 90]
                if d := DATE.search(near):
                    month, year = MONTHS.index(d[1].lower()) + 1, full(d[3] or d[4])
                    found.append(term_of(month, year))
                    if e := DATE.search(near, d.end()):  # "in January 2027 or June 2027", "June 2027, ending in December 2027"
                        between, until = near[d.end():e.start()], MONTHS.index(e[1].lower()) + 1
                        if re.fullmatch(r"\W*or( in)?\W*", between, re.I):
                            found.append(term_of(until, full(e[3] or e[4])))
                        elif re.search(r"\bend", between) and 5 <= month <= 7 and until >= 11 and full(e[3] or e[4]) == year:
                            found.append(f"Fall {year}")
                elif (d := DIGITS.search(near)) and 0 < int(d[1]) < 13:
                    found.append(term_of(int(d[1]), int(d[2])))
    if not found and not any(OTHER_SEASON.search(x) for x in lines):
        if any(SUMMER_JOB.search(x) for x in lines):
            found = [next_term("Summer", when)]
        else:
            found = [t for x in plain if re.search(r"(?i)intern|co-?op|program|term|full.time|\brun\b", x) for t in spans(x, when)]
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
        if re.search(r"high school|graduates? from|recent graduate|not eligible|ineligible|^\W*if you|graduates are|rising graduate|(internship or|full-time) graduate|enrolled or recently|encouraged to apply|s rate\b|including|(will|would) not have|if (you|graduating)|are (also )?welcome|pay rate|\$\d|\bprefer|prior to graduation|(upon|after) graduation (within|for)|\bor (has |have |will have )?graduated\b|available (to|20)|graduates for|best companies|also be considered|full-time (opportunit|position|role|employment|offer)|\(or (has )?graduated|recruiting \S+ \S+ graduates|\(available 20|undergraduates?,? and [\w-]+ graduate student|undergraduate and [\w-]+ graduate", s, re.I):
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


FILLER = rx(r"\b(20\d\d|pays?|hour|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec|career|fair|applicant|inquir(y|ies)|fast|track|co op|studen|bachelor'?s|undergrad|academic|school|year|round|part|full|time|seasonal|cooperative|education|learning|experience|departments?|sites?|plant|work|paid|new|graduates?|pipeline|opportunistic|fellowship|apprentice(ship)?|spring|summer|fall|autumn|winter|internships?|interns?|co-?ops?|programs?|general|interest|positions?|roles?|term|various|multiple|teams?|locations?|all|disciplines?|majors?|opportunit(y|ies)|assessed|rotational|based|tech|technologist|innovation|services?|month|submission|resume|information|applications?|undergraduate|student|college|university|early|careers?|talent|opportunit(y|ies)|futures?|open|pool|season|january|february|march|april|may|june|july|august|september|october|november|december|and|or|the|for|our|us|usa)\b")


# An open-ended title is kept on trust, so its description has to mention something technical, or every major.
TECHNICAL = rx(r"engineer|software|electr|(?<!non-)technical|technolog|comput(?!er (skills|and|literacy|proficien))|robot|scien|(all|any|multiple|various) (majors|disciplines|fields)")
COMMERCIAL = rx(r"\b(sales|customer|business|marketing|retail|financ\w+|account\w*|patients?|clinical|real estate|brokerage)\b")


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
        if not extras and (PURSUING_GRAD.search(line) and not re.search(r"(?i)a plus|not required", line) or GRAD_LINE.search(line) and not OPTIONAL.search(line)):
            found = True
        if len(line) > 600 or "$" in line or not (SEEKING.search(line) or WELCOME.search(line)):
            continue
        if UNDER_WORD.search(line):
            return False
        found = found or not extras and bool(GRAD_WORD.search(line)) and not OPTIONAL.search(line)
    return found


_DATED = r"((?:\d{1,2}(?:st|nd|rd|th)? )?[A-Z][a-z]{2,8}\.? (?:\d{1,2}(?:st|nd|rd|th)?,? )?20\d\d|\d{1,2}/\d{1,2}/(?:20)?\d\d)\b"
CLOSES = re.compile(rf"(?i:closing date|window closes|(?:application )?deadline|applications? (?:will )?closes?|apply (?:by|before)|applications (?:will be )?accepted (?:until|through)|recruiting end date)(?i:[ :]| to apply| for this \w+| is| on|[a-z]+day,)*{_DATED}"
                    rf"|{_DATED} [-–] (?i:application window closes)")
HEDGED = rx(r"at least|anticipat|expect|reserve|extend|until filled|or until|rolling|ongoing|unless|approximate")


def closing_day(text):
    """The last day to apply as 'YYYY-MM-DD', when the posting commits to one."""
    for m in CLOSES.finditer(text):
        if HEDGED.search(text[max(0, m.start() - 80):m.end() + 100]):
            continue
        said = re.sub(r"(?<=\d)(st|nd|rd|th)\b|[,.]", "", m[1] or m[2])
        for form in ("%d %B %Y", "%B %d %Y", "%d %b %Y", "%b %d %Y", "%m/%d/%Y", "%m/%d/%y"):
            try:
                return datetime.strptime(said, form).date().isoformat()
            except ValueError:
                pass
    return ""


ACTIVE = rx(r"\b(active|current)\b[^.\n]{0,60}\b(secret|ts/sci|clearance)\b|\bclearance required to start:? *(ts|top|secret)")
NOT_ACTIVE = rx(r"\b(prefer\w*|desir\w+|plus|obtain\w*|eligib\w+|ability|able|not required|bonus|nice to have)\b")
US_PERSON = rx(r"\bu\.?s\.? (person|citizen)|\bITAR\b|security clearance|\bexport licen[cs]e")
ANYONE = rx(r"\bcitizens?(hip)?,? or\b[^.\n]{0,40}\bauthori[sz]|\bor (have |has )?(the )?(legal|legally|lawful)|not required|may be required|certain positions|regardless|without regard|discriminat|equal opportunity|citizenship status|or national origin|immigration services|some positions|except u\.?s|based on citizenship")


def clearance(text):
    """'Clearance' when one must be held already, 'US person' when citizenship or a similar status is needed."""
    needs, extras = [], False
    for line in re.split(r"[\n•;]|(?<=[a-z)])\.\s", text):
        if len(line) < 60 and (EXTRAS.search(line) or HEADING.search(line)):
            extras = bool(EXTRAS.search(line))
        if ACTIVE.search(line) and not NOT_ACTIVE.search(line) and not extras:
            return ["Clearance"]
        if US_PERSON.search(line) and not ANYONE.search(line):
            needs = ["US person"]
    return needs


def title_screen(title, locations, company=""):
    """Cheap checks that need no description. Returns a reason, or None to keep."""
    if company.strip().lower() in FAKE_COMPANIES:
        return "Fake listing"
    if region(locations) == "foreign" or region(locations) == "unknown" and any(
            "," in x and place(x) == "foreign" for x in re.split(r"[()|]| [-–] ", title)):  # "Intern - Lisbon, PT", "In-Office"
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
    when = date.fromisoformat(job["posted"]) if job.get("posted") else today
    in_title = title_terms(title, when)
    dated = bool(re.search(r"\d\d", title))  # only a stated year can put a job in the past
    in_title = in_title if any(not past(t, today) for t in in_title) or dated else []
    in_title = in_title or listed
    found = in_title or text_terms(text, when)
    upcoming = [t for t in found if not past(t, today)]
    if not upcoming and re.search(rf"\b{today.year + 1}\b", title):
        upcoming = [f"{today.year + 1}"]
    job["term"] = sorted((t for t in upcoming if int(t[-4:]) <= today.year + 2), key=lambda t: (t[-4:], ORDER.get(t.split()[0], 0)))[:4]
    job["area"] = area_of(title, text, job["company"], job["loc"]) or "Other"
    job["tx"] = text_points(text)
    rank(job)

    if day := closing_day(text):
        job["closes"] = day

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
        elif job["area"] == "Open application" and len(text) > 500 and COMMERCIAL.search(text) and not TECHNICAL.search(text):
            why = "Not an engineering role"
        elif closed_by(job, today):
            why = CLOSED
    flags = clearance(text)
    if flags:
        job["flags"] = flags
    if why:
        job["why"] = why
    return job


CLOSED = "Closing date has passed"


def over(job, today):
    """The reason to hide a job whose every stated term has begun since it was read."""
    named = [t for t in job.get("term") or [] if " " in t]
    return f"Past term ({named[0]})" if named and all(past(t, today) for t in named) else None


def closed_by(job, today):
    return job.get("closes", "9") < today.isoformat()


def rank(job):
    """Set the points and tier; 'tx' keeps what the description was worth, since it isn't saved."""
    fit = title_points(job["title"], job["company"], job["area"]) + job.get("tx", 0)
    if fit > STRONG:  # squeeze the top, or the very best would all tie at 100
        fit = STRONG + (fit - STRONG) // 4
    job["fit"] = max(0, min(100, fit))
    job["tier"] = tier_of(job["fit"])
