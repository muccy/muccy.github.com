#!/usr/bin/env python3
"""Proves that tools/build.py finds a forbidden term however it is written (the terms here are invented), and that it keeps lines from ending badly."""
import unittest
from unittest import mock

import build

TERMS = ("Zorbo", "Foo Quux", "Caffè Zorbì", "Studio 54x", "One Two Zor Bap")
FOUND = ("visit Zorbos", "zor<i>bo</i>", "Z.O.R.B.O.", "foo-quux", "foo_quux", "FooQuux", "com.fooquux.app", "foo <b>quux</b>",
         "caffe zorbi", "CAFFÈ ZORBÌ", "Caff&egrave; Zorb&igrave;", "STUDIO 54X!", "one two zor bap", "onetwozorbap")
FINE = ("", "a foo and a quux", "caffè", "studio 54", "one two")


class ForbiddenTerms(unittest.TestCase):
    def setUp(self):
        digests = set().union(*map(build.new_term, TERMS))
        patch = mock.patch.object(build, "forbidden_digests", lambda: digests)
        patch.start()
        self.addCleanup(patch.stop)

    def test_found(self):
        for text in FOUND:
            with self.subTest(text), self.assertRaises(SystemExit):
                build.assert_publishable("page.html", text)

    def test_found_in_the_name_of_a_file(self):
        with self.assertRaises(SystemExit):
            build.assert_publishable("assets/img/foo-quux.webp", "")

    def test_fine(self):
        for text in FINE:
            with self.subTest(text):
                build.assert_publishable("page.html", text)

    def test_refuses_what_it_could_never_find(self):
        for text in ("日本", "one two three four five"):
            with self.subTest(text), self.assertRaises(SystemExit):
                build.new_term(text)


NB = "\u00a0"
TYPESET = {
    "en": {
        "I lead a team of 15 people in the field": f"I lead a{NB}team of{NB}15{NB}people in{NB}the{NB}field",
        "a hands-on Tech Lead since May 2021 & more": f'a{NB}<span class="nb">hands-on</span> <span class="nb">Tech Lead</span> since May{NB}2021 &amp;{NB}more',
    },
    "it": {
        "Seguo la code review e 15 persone": f'Seguo la{NB}<span class="nb">code review</span> e{NB}15{NB}persone',
        "Articoli su Medium": 'Articoli <span class="near">su Medium</span>',
        "Mobile dal 2008, prima 2005–2009": f'Mobile dal{NB}2008, prima <span class="nb">2005–2009</span>',
    },
}


class Typesetting(unittest.TestCase):
    def test_short_words_figures_and_names_stay_with_the_next_word(self):
        for lang, pairs in TYPESET.items():
            for text, expected in pairs.items():
                with self.subTest(text):
                    self.assertEqual(build.typeset(text, lang), expected)

    def test_glued_half_lines_break_again(self):
        self.assertIn(" ", build.loosened(NB.join(("in", "architettura", "e", "la", "direzione"))))


if __name__ == "__main__":
    unittest.main()
