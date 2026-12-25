"""Ranks a posting from 0 to 100 for this student, as a sum of the points below.

The points came from comparing the rules with about 2,500 postings that were read and graded
one by one, so change them a little at a time. A tier is just a range of points.
"""
import re


def rx(p):
    return re.compile(p, re.I)


TITLE = {
    "embedded": rx(r"\b(embedded|firmware|microcontroller|mcu|rtos|bsp|device driver)s?\b"),
    "controls": rx(r"\b(controls?|gnc|guidance|mechatronics?|plc|scada|motor|autopilot|actuat\w+|flight software|state estimation|digital twin)\b"),
    "power": rx(r"\b(power (electronics?|systems?|conversion|engineer\w*|delivery|distribution)|grid|substation|protection (&|and|engineer\w*)|relay|transmission|distribution|inverter|bms|battery|high voltage|derms|interconnection)\b"),
    "robotics": rx(r"\b(robot\w*|autonom\w+|drones?|uas|uav)\b"),
    "electrical": rx(r"\b(electrical|electronics?|ece|ee|e/e|avionics|instrumentation)\b"),
    "hardware": rx(r"\b(hardware|pcb|circuits?|board)\b"),
    "bench": rx(r"\b(test|validation|verification|hil|hardware.in.(the.)?loop|integration)\b"),
    "systems": rx(r"\bsystems? (engineer\w*|integration)\b"),
    "rf_optics": rx(r"\b(rf|antenna|wireless|microwave|radar|optic\w*|photonics?|laser|electro.optical|electromagnetics?|acoustics?|power amplifier|electronic warfare|5g|6g)\b"),
    "chip": rx(r"\b(asic|rtl|vlsi|soc|analog|mixed.signal|ic|rfic|silicon|cmos|physical (design|verification)|design for test|dft|electronic design automation|electrical cad|failure analysis|memory|wafer|layout|packaging|device|fpga)\b"),
    "mechanical": rx(r"\b(mechanical|thermal|structur\w+|propulsion|engine|fluids?|piping|cad|process (engineer\w*|utilities|safety)|fire protection|materials?|chemical|gas utilities|electro.mechanical|mcad|mechanics|mechanisms?|nvh|durability|corrosion|turbine blades|stamping|actuation mechanical|nuclear|composites?|industrial)\b"),
    "building": rx(r"\b(mep|hvac|building|lighting|transit|facilit(y|ies)|construction|project engineer\w*|field engineer\w*|estimat\w+|utilities|highway|aviation)\b"),
    "technician": rx(r"\b(technicians?|technologist|drafter|drafting|designer|assembly|maintenance|hardware (administration|support|service)|operator|trades?)\b"),
    "business": rx(r"\b(product manage\w+|product manager|program manage\w+|project manage\w+|sales|market\w*|business|analyst|economics?|advocacy|policy|investment|debt|corporate|customer|procurement|sourcing|energy efficiency|product development|operation(al|s) excellence|(solar|renewable) (development|operations))\b"),
    "research": rx(r"\b(research (scientist|intern\w*|engineer\w*)|applied scien\w+|research fellow)\b|^research\b"),
    "software": rx(r"\b(software|swe|developer|devops|site reliability|full.?stack|web|cloud|mobile|platform|application)\b"),
    "ml": rx(r"\b(ai|ml|machine learning|deep learning|computer vision|perception|data|analytics|foundation models?|llm)\b"),
    "it": rx(r"\b(information technology|it|help ?desk|network\w*|cyber\w*|security|site reliability|process automation|power (bi|platform|apps))\b"),
    "plant": rx(r"\b(manufacturing|production|quality|reliability|lean|continuous improvement|equipment|automation)\b"),
    "senior": rx(r"\b(iii|senior|post.?bachelor\w*|thesis)\b"),
}

# Very hard to get into: a good match there is worth a try, not a first choice.
COMPANY = {
    "selective": rx(r"^(google|alphabet|meta|apple|openai|anthropic|netflix|nvidia|microsoft|amazon\w*|annapurna|stripe|databricks|jane street|citadel|hudson river|two sigma|de shaw|d\. ?e\. ?shaw|optiver|imc|drw|jump trading|waymo|deepmind|xai|scale ai|figma|palantir|ramp|notion|cursor|anysphere|snowflake|spacex|tiktok|bytedance|roblox|airbnb|uber|x, the moonshot"
                   r"|tesla|neuralink|boston dynamics|figure|zoox|johns hopkins|etched|verkada|skydio|blizzard|toyota research|intuitive|the allen inst\w*)\b"),
    "chipmaker": rx(r"^(skyworks|qorvo|macom|micron|marvell|globalfoundries|intel|amd|advanced micro|broadcom|qualcomm|samsung|sk hynix|lightmatter|asml|kla|lam research|applied materials|western digital|seagate|nokia|ibm|synopsys|cadence|renesas|lumentum|solidigm|sandisk|tokyo electron|asm)\b"),
    "design_firm": rx(r"^(hntb|kimley|arup|aecom|wsp|jacobs|hdr|cdm smith|stantec|syska|mead & hunt|thornton|sargent|kiewit|burns|black & veatch|crb|ardurra|webber|moss & assoc\w*|ryan comp\w*|atkins\w*|jensen hughes|gannett|tetra tech|michael baker|henderson|salas|imeg|affiliated eng\w*|wood\b|hatch|ghd|kpff|mott|parsons)"),
}

SKILLS = {
    "embedded c": rx(r"\bembedded (c\b|c/c\+\+|software|systems?|linux)|\bmicrocontrollers?\b|\bfirmware\b|\bstm32\b|\brtos\b"),
    "buses": rx(r"\b(i2c|spi|uart|can bus|modbus|ethercat)\b"),
    "control": rx(r"\b(pid|control (systems?|theory|loops?|algorithms?)|controls engineer\w*|motor (control|drive)s?|plcs?|scada|hmi|closed.loop)\b"),
    "power": rx(r"\b(power (electronics|systems?|conversion|supply|supplies|converters?)|inverters?|protective relay\w*|substations?|switchgear|load flow|etap|psse|pscad)\b"),
    "bench": rx(r"\b(oscilloscopes?|multimeters?|soldering|bring.?up|hardware.in.the.loop|hil|test (fixtures?|benches|stands?|automation)|data acquisition)\b"),
    "boards": rx(r"\b(pcbs?|pcbas?|schematics?|altium|kicad|circuit (design|boards?|analysis))\b"),
    "robots": rx(r"\b(robot\w*|ros ?2?|sensor fusion|kinematics|autonomous)\b"),
    "tools": rx(r"\b(matlab|simulink|python)\b"),
}
# Work the student has done, counted by how many different terms a description uses.
DEPTH = {
    "embedded": rx(r"\b(embedded (c\b|c/c\+\+|software|systems?|linux|firmware|devices?)|microcontrollers?|firmware|stm32|rtos|real.time (operating|software|control|systems?)|i2c|spi|uart|can bus|device drivers?|bootloader|hardware.in.the.loop|hil|bring.?up)\b"),
    "power": rx(r"\b(substations?|protective relay\w*|relay settings?|protection and control|transmission (lines?|planning|system)|distribution (system|network|feeder|planning|engineering)\w*|load flow|power flow|switchgear|one.line|single.line|short.circuit|etap|pscad|psse|power (electronics|systems?)|inverters?|microgrids?|interconnection)\b"),
    "controls": rx(r"\b(plcs?|hmis?|scada|pid|ladder logic|control (systems?|loops?|algorithms?|panels?)|controls engineer\w*|motor control|simulink|servo\w*)\b"),
}
EE_MAJOR = rx(r"\b(electrical|computer|electronics?|mechatronics?|robotics|controls?)[^.\n]{0,40}engineering\b|\bECE\b|\bEE\b|\bengineering (degree|discipline|major|student|field)")
OTHER_MAJOR = rx(r"\b(mechanical|civil|chemical|industrial|materials?|aerospace|structural|environmental|construction)[^.\n]{0,40}engineering\b|\b(finance|economics|accounting|marketing|business administration|supply chain|biology|chemistry|construction management)\b")
RF_TEXT = rx(r"\b(antennas?|electromagnetics?|microwave|network analyzers?|hfss|photonics?|optical design|zemax)\b")
CHIP_TEXT = rx(r"\b(verilog|systemverilog|uvm|vhdl|vlsi|tape.?out|device physics|cadence virtuoso|spice)\b")
TRADE = rx(r"\b(associate'?s? degree|two.year (degree|program)|2.year (degree|program)|trade school|technical school|vocational)\b")
GRAD_PREFERRED = rx(r"\b(master'?s?|m\.?s\.?|ph\.?d)\b[^.\n]{0,40}\bprefer|prefer\w*[^.\n]{0,40}\b(master'?s|ph\.?d)|\b(two|three|2|3)\+? years")
# Wants someone who already lives nearby, often for part-time work during the semester.
LOCAL = rx(r"\blocal candidates|\bcandidates? (who are |must be )?local to|\blocal to the\b[^.\n]{0,40}\barea|\b(university|college)\b[^.\n]{0,30}\blocal to|\battending a local (university|college)|\b(reside|live|located|living) within\b[^.\n]{0,40}\b(miles|commut)|\bwithin (a )?(reasonable )?commut\w+ distance|\b(must|currently) (currently |already )?(live|reside) (in|near)")
PART_TIME = rx(r"\bpart.time\b[^.\n]{0,80}\b(school year|semesters?|academic year|year.round)|\b(school year|semesters?|academic year|year.round)\b[^.\n]{0,80}\bpart.time\b|\b(15|20|25|29)\+? (hours|hrs)( per| a|/)? ?week")
DEEP_ML = rx(r"\b(pytorch|tensorflow|transformers?|publications?|neurips|cvpr|icra)\b")


BASE = 52
POINTS = {
    "area:Electrical / hardware": 16, "area:Controls / GNC": 12, "area:Robotics / autonomy": 12, "area:Power / energy": 11,
    "area:Embedded / firmware": 9, "area:Chip product / apps": 7, "area:Test / validation": 6, "area:Mechanical / aero": 3,
    "area:Chip design": 2, "area:Manufacturing / automation": -4, "area:Research": -5, "area:Software": -6,
    "area:General engineering": -7, "area:Open application": -9, "area:Quant": -11, "area:Field / applications": -16,
    "area:Technical product": -19,
    "company:chipmaker": -6, "company:design_firm": -14, "company:selective": -15,
    "text:ee major": 11, "text:deep ml": 3, "text:skills": 1, "text:embedded": 3, "text:power": 5, "text:controls": 4,
    "text:grad preferred": -6, "text:read": -12, "text:local": -10, "text:part time": -5,
    "text:other major only": -12, "text:trade": -14,
    "title:embedded": 31, "title:controls": 19, "title:power": 15, "title:electrical": 13, "title:systems": 11,
    "title:bench": 10, "title:robotics": 6, "title:software": 3, "title:hardware": 2, "title:senior": -4,
    "title:building": -5, "title:ml": -6, "title:business": -19, "title:mechanical": -14, "title:chip": -15, "title:it": -16,
    "title:rf_optics": -20, "title:technician": -37, "title:research": -26,
}


def tier_of(fit):
    return "strong" if fit >= STRONG else "realistic" if fit >= REALISTIC else "long"


STRONG, REALISTIC = 80, 45


def title_parts(title, company, area):
    parts = ["area:" + area]
    parts += ["title:" + k for k, p in TITLE.items() if p.search(title)]
    parts += ["company:" + k for k, p in COMPANY.items() if p.search(company)]
    return parts


def text_parts(text):
    """{part: how many times it counts}. Empty when there is no description, which leaves the title to decide."""
    if not text:
        return {}
    def distinct(p, most):
        return min(most, len({m[0].lower() for m in p.finditer(text)}))
    ee = bool(EE_MAJOR.search(text))
    parts = {"text:read": 1, "text:skills": min(5, sum(bool(p.search(text)) for p in SKILLS.values())),
             "text:ee major": ee, "text:other major only": not ee and bool(OTHER_MAJOR.search(text)),
             "text:rf": distinct(RF_TEXT, 2), "text:chip": distinct(CHIP_TEXT, 2), "text:trade": bool(TRADE.search(text)),
             "text:deep ml": distinct(DEEP_ML, 2), "text:grad preferred": bool(GRAD_PREFERRED.search(text)),
             "text:local": bool(LOCAL.search(text)), "text:part time": bool(PART_TIME.search(text))}
    parts |= {"text:" + k: distinct(p, 3) for k, p in DEPTH.items()}
    return {k: int(v) for k, v in parts.items() if v}


def title_points(title, company, area):
    return BASE + sum(POINTS.get(p, 0) for p in title_parts(title, company, area))


def text_points(text):
    return sum(POINTS.get(p, 0) * n for p, n in text_parts(text).items())
