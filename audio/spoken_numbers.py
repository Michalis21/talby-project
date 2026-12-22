"""Numbers as words, the way a person says them, for the natural voice (CAT-A367).

The voice model drops or changes digits it finds hard ("-3 degrees" came out as "3 degrees", "1,250" as "11050"), and a
wrong number is worse than a flat voice. Words are read reliably, so no digit ever reaches the model. English only.
"""
import re

ONES = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen "
        "eighteen nineteen").split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()
SCALES = ((10 ** 12, "trillion"), (10 ** 9, "billion"), (10 ** 6, "million"), (1000, "thousand"))
ORDINAL = {"one": "first", "two": "second", "three": "third", "five": "fifth", "eight": "eighth", "nine": "ninth", "twelve": "twelfth"}
MONEY = {"euro": "cent", "dollar": "cent", "pound": "pence"}
MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December"


def digits(text):
    """One at a time: codes, phone numbers and whatever follows a decimal point."""
    return " ".join(ONES[int(c)] for c in text)


def cardinal(n):
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + ("-" + ONES[n % 10] if n % 10 else "")
    if n < 1000:
        return ONES[n // 100] + " hundred" + (" and " + cardinal(n % 100) if n % 100 else "")
    for size, name in SCALES:
        if n >= size:
            rest = n % size
            return cardinal(n // size) + " " + name + ((" and " if rest < 100 else " ") + cardinal(rest) if rest else "")
    return ""


def ordinal(n):
    head, mark, last = re.match(r"(.*?)([ -]?)([a-z]+)$", cardinal(n)).groups()
    return head + mark + (ORDINAL.get(last) or (last[:-1] + "ieth" if last.endswith("y") else last + "th"))


def year(n):
    if n % 1000 < 10:                                   # 2000, 2007
        return cardinal(n)
    if n % 100 == 0:                                    # 1900
        return cardinal(n // 100) + " hundred"
    return cardinal(n // 100) + " " + ("oh " + ONES[n % 100] if n % 100 < 10 else cardinal(n % 100))


def decade(n):
    said = year(n)
    return said[:-1] + "ies" if said.endswith("y") else said + "s"


def whole(text):
    """A run of digits, with or without thousands commas."""
    plain = text.replace(",", "")
    if len(plain) > 15 or (len(plain) > 1 and plain[0] == "0"):
        return digits(plain)
    return cardinal(int(plain))


def number(text):
    head, _, tail = text.partition(".")
    return whole(head or "0") + (" point " + digits(tail) if tail else "")


def clock(match):
    hour, minute, second = int(match[1]), int(match[2]), match[3]
    if hour > 24 or minute > 59:
        return cardinal(hour) + " to " + cardinal(minute)   # A score or a ratio.
    half = (match[4] or "").replace(".", "").replace(" ", "").upper()
    if half and minute == 0:
        said = cardinal(hour)
    elif minute == 0:
        said = cardinal(hour) + (" o'clock" if 0 < hour < 13 else " hundred" if hour else " o'clock")
    else:
        said = cardinal(hour) + (" oh " if minute < 10 else " ") + cardinal(minute)
    if second:
        said += " and " + cardinal(int(second)) + " seconds"
    return said + (" " + half if half else "")


def money(match):
    amount, unit = match[1], match[3]
    coins, small = int(match[2]), MONEY[unit.lower()]
    main = whole(amount) + " " + unit + ("" if amount == "1" else "s")
    return main if not coins else main + " and " + cardinal(coins) + " " + small + ("" if coins == 1 or small == "pence" else "s")


NUMBER = r"\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![\d])|\d+(?:\.\d+)?|(?<![\w.])\.\d+"
PARTS = {"1/2": "one half", "1/3": "one third", "2/3": "two thirds", "1/4": "one quarter", "3/4": "three quarters", "24/7": "twenty-four seven"}
SIGNS = str.maketrans({"\u00bd": " 1/2", "\u2153": " 1/3", "\u2154": " 2/3", "\u00bc": " 1/4", "\u00be": " 3/4", "\u00b2": " squared ", "\u00b3": " cubed ", "\u2212": "-", "\u2013": "-", "\u2011": "-"})


def part(match):
    """1/2 is one half, 7/10 seven out of ten, 2 1/2 two and a half."""
    before, said = match[1], PARTS.get(match[2])
    if not said:
        a, b = match[2].split("/")
        said = whole(a) + " out of " + whole(b)
    return f"{whole(before.strip())} and {said.replace('one ', 'a ')}" if before else said


def in_words(text):
    text = text.translate(SIGNS)
    if not re.search(r"\d", text):
        return text
    sub = lambda pattern, new, flags=0: re.sub(pattern, new, text, flags=flags)
    text = sub(r"\b(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s?([ap]\.?\s?m)\b)?", clock, re.I)
    text = sub(r"(?<=\d):(?=\d)", " to ")
    text = sub(r"\b(\d{1,2})/(\d{1,2})/((?:19|20)\d\d)\b", lambda m: f"{cardinal(int(m[1]))}, {cardinal(int(m[2]))}, {year(int(m[3]))}")
    text = sub(r"(?<![\d/.,])(\d+ +)?(\d{1,4}/\d{1,4})(?![\d/])", part)
    text = sub(r"(?<=\d),(?=\d{1,2}(?!\d)|\d{4,})", ", ")
    text = sub(r"\b(\d[\d,]*)\.(\d{2})\s(euro|dollar|pound)s?\b", money, re.I)
    # Versions and addresses: 2.1.4. The last dot of a sentence is not part of one.
    text = sub(r"\b\d+(?:\.\d+){2,}\b", lambda m: " point ".join(whole(p) for p in m[0].split(".")))
    # 2026-12-22 is a date, 3-1 a score, 5-10 a range, and -3 is below zero.
    text = sub(r"\b((?:19|20)\d\d)-(\d\d)-(\d\d)\b", lambda m: f"{year(int(m[1]))}, {cardinal(int(m[2]))}, {cardinal(int(m[3]))}")
    text = sub(r"(?<=\d) - (?=\d[\d.,]* ?[-+=\u00d7*\u00f7])", " minus ")
    text = sub(r"(?<=\d)\s?-\s?(?=\d)", " to ")
    text = sub(r"(?:(?<=^)|(?<=[\s(=]))-\s?(?=[.\d])", "minus ")
    text = sub(r"(?<=\d)\s*([+=\u00d7*\u00f7])\s*(?=\d|minus)", lambda m: {"+": " plus ", "=": " equals ", "\u00f7": " divided by "}.get(m[1], " times "))
    text = sub(r"(?<=\d)\s?%", " percent")
    text = sub(r"\b(\d+)(st|nd|rd|th)\b", lambda m: ordinal(int(m[1])) if len(m[1]) < 10 else m[0])
    # A year only where one is meant: after a word that places it in time, or after a month.
    text = sub(r"\b((?i:in|since|until|from|by|year|year was|before|after)|" + MONTHS + r"),? ((?:1[1-9]|20)\d\d)\b(?![.,]\d)(?=\s*(?:$|[.,;:!?)]|to\b|and\b|was\b|is\b))",
               lambda m: m[1] + " " + year(int(m[2])))
    text = sub(r"(?<=[a-z]) to (20\d\d|19\d\d)\b(?=\s*(?:$|[.,;!?)]))", lambda m: " to " + year(int(m[1])))
    text = sub(r"\b((?:1[1-9]|20)\d0)s\b", lambda m: decade(int(m[1])))
    # A phone number or code: groups of digits with only a space between them stand together.
    text = sub(r"(?<![\d.,])\+?\d{2,}(?:[ ]\d{2,})+(?![\d.,]\d)", lambda m: ", ".join(digits(g.lstrip("+")) for g in m[0].split()))
    # MP3, H2O and 4K: the number is its own word.
    text = sub(r"(?<=[A-Za-z])(?=\d)|(?<=\d)(?=[A-Za-z])", " ")
    text = sub(NUMBER, lambda m: number(m[0]))
    return re.sub(r"\s{2,}", " ", text).strip()
