import copy
import json
import unittest
from xml.etree import ElementTree as ET
import expanded as e

def fixture():
    doc=ET.Element('testsuites')
    suite=ET.SubElement(doc,'testsuite',{'name':e.SUITE,'tests':'4','assertions':str(sum(e.NAMES.values())),'failures':'0','errors':'0','skipped':'0'})
    for name,count in e.NAMES.items():
        ET.SubElement(suite,'testcase',{'name':name,'class':e.SUITE,'assertions':str(count)})
    return doc

class EvidenceGuard(unittest.TestCase):
    def test_green(self):self.assertEqual(e.guard(ET.tostring(fixture()))['tests'],4)
    def test_skipped(self):
        d=fixture();ET.SubElement(d[0][0],'skipped')
        with self.assertRaises(ValueError):e.guard(ET.tostring(d))
    def test_failure(self):
        d=fixture();ET.SubElement(d[0][0],'failure')
        with self.assertRaises(ValueError):e.guard(ET.tostring(d))
    def test_duplicate_name(self):
        d=fixture();d[0][1].set('name',d[0][0].get('name'))
        with self.assertRaises(ValueError):e.guard(ET.tostring(d))
    def test_unknown_name(self):
        d=fixture();d[0][1].set('name','not_selected')
        with self.assertRaises(ValueError):e.guard(ET.tostring(d))
    def test_assertions_under_minimum(self):
        d=fixture();d[0][1].set('assertions','0')
        with self.assertRaises(ValueError):e.guard(ET.tostring(d))
    def test_sum_mismatch(self):
        d=fixture();d[0].set('assertions','999')
        with self.assertRaises(ValueError):e.guard(ET.tostring(d))
    def test_report_count_mismatch(self):
        d=fixture();d[0].set('tests','5')
        with self.assertRaises(ValueError):e.guard(ET.tostring(d))
    def test_wrong_class(self):
        d=fixture();d[0][0].set('class','Wrong')
        with self.assertRaises(ValueError):e.guard(ET.tostring(d))
    def test_pinned_source_changed(self):
        with self.assertRaises(ValueError):e.inject(b'<?php class McpTest {}',b'')
if __name__=='__main__':unittest.main()
