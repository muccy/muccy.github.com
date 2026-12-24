#!/usr/bin/env python3
"""Proves that tools/build.py finds a forbidden term however it is written. The terms here are invented."""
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


if __name__ == "__main__":
    unittest.main()
