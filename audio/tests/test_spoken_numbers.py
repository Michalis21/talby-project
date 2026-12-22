import re

import pytest

import natural_voice as nv
from spoken_numbers import in_words

SAID = {
    "18 percent of 240 is 43.2.": "eighteen percent of two hundred and forty is forty-three point two.",
    "It is -3 degrees.": "It is minus three degrees.",
    "It is \u22123.5 now": "It is minus three point five now",
    "You have 1,250 photos.": "You have one thousand two hundred and fifty photos.",
    "It costs 5.50 euros.": "It costs five euros and fifty cents.",
    "1.01 pounds": "one pound and one pence",
    "Your alarm is set for 10:30.": "Your alarm is set for ten thirty.",
    "At 7:05 am": "At seven oh five AM",
    "It starts at 14:05": "It starts at fourteen oh five",
    "In 1987.": "In nineteen eighty-seven.",
    "In 1250 files": "In one thousand two hundred and fifty files",
    "22 December 2026": "twenty-two December twenty twenty-six",
    "from 1999 to 2024": "from nineteen ninety-nine to twenty twenty-four",
    "the 1980s": "the nineteen eighties",
    "score 3-1": "score three to one",
    "5 \u2013 10 minutes": "five to ten minutes",
    "50 - 20 = 30": "fifty minus twenty equals thirty",
    "Call 555 0142": "Call five five five, zero one four two",
    "Version 2.1.4 is out.": "Version two point one point four is out.",
    "the 1st, 2nd and 21st": "the first, second and twenty-first",
    "MP3 and 4K": "MP three and four K",
    "2\u00bd hours": "two and a half hours",
    "7/10": "seven out of ten",
    "1,2,3": "one, two, three",
    "0.5": "zero point five",
    "1000000 dollars": "one million dollars",
    "No numbers here.": "No numbers here.",
}


@pytest.mark.parametrize("text", SAID)
def test_numbers_are_said_the_way_a_person_says_them(text):
    assert in_words(text) == SAID[text]


def test_no_digit_ever_reaches_the_voice():
    for text in [*SAID, "192.168.1.1", "007", "9" * 40, "24/7", "0:30", "99:99", "1.", "3PM", "a1b2c3", "\u00b2 \u0663", "12/31/2026", "+30 210 555 0100", "1/0"]:
        assert not re.search(r"\d", nv.clean(text)), nv.clean(text)


def test_big_and_round_numbers():
    assert in_words("999999") == "nine hundred and ninety-nine thousand nine hundred and ninety-nine"
    assert in_words("1000001") == "one million and one"
    assert in_words("2000000000") == "two billion"
