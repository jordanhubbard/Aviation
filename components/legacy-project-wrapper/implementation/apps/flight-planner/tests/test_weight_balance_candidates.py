"""Owned candidate-only source parsing; no providers, normal Stores or model execution."""
import base64
from copy import deepcopy
from fractions import Fraction
import hashlib
import importlib
import json
from pathlib import Path
import socket
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parent))
import test_weight_balance_sources as fixture
core=importlib.import_module(fixture.PACKAGE+'.weight_balance_candidates')
storage=fixture.storage
library=fixture.library


def passage(text,**values):
    return dict(text=text,page=1,label='i',passage_id=1,offset=20,candidate_method='native-text',**values)


class QuantityTests(unittest.TestCase):
    def parse(self,text,**options):
        return core.parse_passage(passage(text),binding={'document':'owned-synthetic'},**options)

    def test_exact_metric_and_signed_unit_ratios(self):
        for text,unit,value in [
            ('Basic empty weight: 453.59237 kg','lb',Fraction(1000)),
            ('Empty arm: −25.4 mm','in',Fraction(-1)),
            ('Empty arm: 2.54 cm','in',Fraction(1)),
            ('Empty arm: -0.0254 m','in',Fraction(-1)),
            ('Empty arm: 2 ft','in',Fraction(24)),
            ('Empty moment: -1 kg-m','lb-in',-Fraction(500000000000,5760623099)),
            ('Empty moment: -1,200 lb-in','lb-in',Fraction(-1200)),
            ('Empty moment: -1,200 lb in','lb-in',Fraction(-1200)),
            ('Usable fuel: 40 US gal','USgal',Fraction(40)),
            ('Cruise fuel consumption: 9.5 U.S. gallons/hour','USgal/h',Fraction(19,2)),
        ]:
            with self.subTest(text=text):
                facts,limitations,truncated=self.parse(text)
                self.assertEqual(len(facts),1,(text,limitations))
                canonical=facts[0]['canonical']
                self.assertEqual(canonical['unit'],unit)
                self.assertEqual(Fraction(int(canonical['numerator']),int(canonical['denominator'])),value)
                self.assertAlmostEqual(canonical['value'],float(value))
                self.assertFalse(truncated)

    def test_quotes_offsets_context_and_deterministic_binding(self):
        text='Context before\nEmpty arm: -2.5 in\nContext after'
        first=self.parse(text)[0][0];again=self.parse(text)[0][0]
        self.assertEqual(first,again);self.assertEqual(text[first['start']:first['end']],'-2.5 in')
        self.assertEqual(first['document_text_offset'],20+first['start'])
        self.assertEqual(first['quote'],'Empty arm: -2.5 in')
        self.assertIn('Context before',first['context']);self.assertIn('Context after',first['context'])
        self.assertEqual(first['review_status'],'unreviewed')
        changed=core.parse_passage(passage(text),binding={'document':'another-owned-index'})[0][0]
        self.assertNotEqual(first['id'],changed['id'])

    def test_ambiguous_gallons_gph_scaled_moments_and_compound_units_are_not_salvaged(self):
        for text in ['Fuel capacity: 40 gal','Fuel burn: 10 GPH','Empty moment: 20 lb-in/1000',
                     'Empty moment/1000: 20 lb-in','Fuel density: 6 lb/gal','Fuel density: 6 lb per gallon','Empty weight: 12,34 lb',
                     'Empty weight: 12 345 lb','Empty weight: 1.5e3 lb',
                     'Empty weight: 1/2 lb','Empty moment: 10*1000 lb-in',
                     'Gross weight: 2000 to 2300 lb','Gross weight: 2000–2300 lb']:
            with self.subTest(text=text):
                facts,limitations,_=self.parse(text)
                self.assertEqual(facts,[],(text,facts))
                self.assertTrue(limitations)

    def test_detached_minus_or_unicode_dash_never_becomes_a_positive_arm(self):
        for sign in ['-','−','‐','–','—','﹣','－','+']:
            for spacing in ['', ' ']:
                text='Empty arm: '+sign+spacing+'2 in'
                facts,limitations,_=self.parse(text)
                if spacing=='' and sign in ['-','−','+']:
                    self.assertEqual(len(facts),1)
                    self.assertEqual(facts[0]['canonical']['value'],2 if sign=='+' else -2)
                else:
                    self.assertEqual(facts,[],text)
                    self.assertIn('detached-or-ambiguous-sign-needs-review',limitations)

    def test_actual_loading_weight_does_not_become_a_configuration_limit_hint(self):
        fact=self.parse('Takeoff weight: 2000 lb')[0][0]
        self.assertEqual(fact['field_hints'],[])
        self.assertIn('weight-limit-label-unverified',fact['warnings'])

    def test_field_hints_never_map_multiple_quantities_or_per_engine_rates(self):
        facts,_,_=self.parse('Empty weight: 1000 lb (453.59 kg)')
        self.assertEqual(len(facts),2);self.assertTrue(all(not fact['field_hints'] for fact in facts))
        fact=self.parse('Fuel consumption per engine: 8 US gal/h')[0][0]
        self.assertEqual(fact['field_hints'],[])
        self.assertIn('per-engine-rate-not-total-aircraft',fact['warnings'])
        self.assertIn('total-aircraft-fuel-rate-basis-unverified',fact['warnings'])
        hinted=self.parse('Maximum takeoff weight: 2,550 lb')[0][0]
        self.assertEqual(hinted['field_hints'],[dict(kind='configuration',field='weight_limits.takeoff_lb')])

    def test_seats_include_out_of_scope_values_without_inventing_layout(self):
        for count in [1,4,8,9,20]:
            fact=self.parse('Installed seats: '+str(count))[0][0]
            self.assertEqual(fact['canonical']['value'],count)
            self.assertEqual(fact['field_hints'],[dict(kind='configuration',field='seat_count')])
            self.assertEqual('installed-seat-count-outside-ga-scope' in fact['warnings'],count>8)
            self.assertNotIn('seats',fact)

    def test_semicolon_fields_remain_separate_and_limits_cannot_increase(self):
        facts,_,_=self.parse('Empty weight: 1000 lb; Empty arm: -2 in')
        self.assertEqual(len(facts),2);self.assertTrue(all(fact['field_hints'] for fact in facts))
        facts,limitations,truncated=self.parse('Empty weight: 1000 lb\nEmpty arm: 2 in',limits=core.CandidateLimits(facts=1))
        self.assertEqual(len(facts),1);self.assertTrue(truncated);self.assertIn('fact-count-limit',limitations)
        for key in vars(core.CandidateLimits()):
            for value in [True,0,-1,getattr(core.CandidateLimits(),key)+1]:
                with self.subTest(key=key,value=value),self.assertRaises(ValueError):core.CandidateLimits(**{key:value})


class RetainedCandidateTests(unittest.TestCase):
    # Reuse only owned original/image/review fixture helpers; no inherited tests.
    review=fixture.LibraryCohortTests.review
    synthetic_preview=fixture.LibraryCohortTests.synthetic_preview
    apply_explicit=fixture.LibraryCohortTests.apply_explicit

    def setUp(self):
        fixture.LibraryCohortTests.setUp(self)
        self.text='Owned handbook example, not a measured aircraft\nBasic empty weight: 1000 lb\nEmpty arm: -2 in\nCruise fuel consumption: 9 US gal/h\nInstalled seats: 4\n'
        with self.store.connection() as c:
            c.execute('UPDATE passages SET text=? WHERE document_id=?',(self.text,self.document))
        self.refresh_pin()

    def refresh_pin(self):
        self.index=self.store.index_identity(self.document)

    def preview(self,**values):
        arguments=dict(expected_revision=self.type['revision'],document_id=self.document,
            expected_sha256=self.sha,expected_index_identity=self.index)
        arguments.update(values)
        with patch.object(socket,'create_connection',side_effect=AssertionError('Forbidden network')), \
             patch.object(socket,'getaddrinfo',side_effect=AssertionError('Forbidden DNS')):
            return core.preview(self.store,self.catalog,self.type['id'],**arguments)

    def snapshot(self):
        with self.store.connection() as c:
            return '\n'.join(c.iterdump())

    def test_read_only_real_original_pins_with_no_record_or_sample_promotion(self):
        before=self.snapshot();first=self.preview();again=self.preview()
        self.assertEqual(before,self.snapshot());self.assertEqual(first,again)
        self.assertEqual(first['status'],'candidates');self.assertEqual(len(first['facts']),4)
        self.assertTrue(first['planning_only']);self.assertTrue(first['candidate_only'])
        self.assertFalse(first['automatic_numeric_promotion']);self.assertEqual(first['numeric_records_created'],0)
        self.assertEqual(first['source_admission'],'not-evaluated');self.assertEqual(first['flight_eligibility'],'ineligible')
        self.assertEqual(first['document']['context']['variant'],'Owned variant')
        self.assertFalse(first['coverage_complete']);self.assertIsNotNone(first['fingerprint'])
        self.assertTrue(all(f['method']=='native-text' and f['review_status']=='unreviewed' for f in first['facts']))

    def test_wrong_type_stale_type_and_document_original_pins_refuse(self):
        for values in [dict(expected_revision=True),dict(expected_revision=99),dict(document_id='doc_wrong'),
                       dict(expected_sha256='f'*64),dict(expected_index_identity='f'*64),
                       dict(document_id='doc_'+'0'*32),dict(pages=[True]),dict(pages=[1,1]),
                       dict(pages=[2]),dict(pages=[1],after_page=1),dict(after_page=True)]:
            with self.subTest(values=values),self.assertRaises((storage.InvalidRecord,storage.RecordConflict)):
                self.preview(**values)
        with self.store.connection() as c:c.execute("UPDATE documents SET icao='ZZ79' WHERE id=?",(self.document,))
        self.refresh_pin()
        with self.assertRaises(storage.RecordConflict):self.preview()

    def test_changed_original_missing_original_and_symlink_refuse(self):
        self.path.write_bytes(b'changed')
        with self.assertRaises(storage.InvalidRecord):self.preview()
        self.path.unlink()
        with self.assertRaises(storage.InvalidRecord):self.preview()
        other=self.path.with_suffix('.owned');other.write_bytes(self.data);self.path.symlink_to(other)
        with self.assertRaises(storage.InvalidRecord):self.preview()

    def test_changed_index_without_catalog_write_invalidates_prior_preview(self):
        first=self.preview()
        with self.store.connection() as c:c.execute("UPDATE passages SET text=text||' More' WHERE document_id=?",(self.document,))
        with self.assertRaises(storage.RecordConflict):self.preview()
        self.refresh_pin();self.assertNotEqual(self.preview()['fingerprint'],first['fingerprint'])

    def test_automatic_keyword_pages_and_explicit_window_cursor(self):
        with self.store.connection() as c:
            c.execute('UPDATE documents SET extraction=? WHERE id=?',(json.dumps(dict(page_count=4)),self.document))
            for page,text in [(2,'No relevant indexed words'),(3,'Empty weight: 1100 lb'),(4,'Fuel consumption: 10 US gal/h')]:
                c.execute("INSERT INTO passages(document_id,page,label,offset,text,method) VALUES (?,?,?,0,?,'text')",
                    (self.document,page,str(page),text))
        self.refresh_pin()
        first=self.preview(limits=core.CandidateLimits(pages=1))
        self.assertEqual([p['page'] for p in first['pages']],[1]);self.assertEqual(first['next_after_page'],1)
        second=self.preview(after_page=1,limits=core.CandidateLimits(pages=1))
        self.assertEqual([p['page'] for p in second['pages']],[3]);self.assertEqual(second['next_after_page'],3)
        last=self.preview(after_page=3)
        self.assertEqual([p['page'] for p in last['pages']],[4]);self.assertIsNone(last['next_after_page'])
        empty=self.preview(pages=[2]);self.assertEqual(empty['status'],'no-candidates')

    def test_fact_truncation_does_not_hide_later_selected_page_budget_exhaustion(self):
        with self.store.connection() as c:
            c.execute('UPDATE documents SET extraction=? WHERE id=?',(json.dumps(dict(page_count=2)),self.document))
            c.execute("INSERT INTO passages(document_id,page,label,offset,text,method) VALUES (?,2,'2',0,?,'text')",
                (self.document,'Empty weight: 1200 lb\n'+'a'*100))
        self.refresh_pin()
        result=self.preview(pages=[1,2],limits=core.CandidateLimits(facts=1,line_characters=80))
        self.assertEqual(result['status'],'indeterminate');self.assertEqual(result['facts'],[])
        self.assertIsNone(result['fingerprint'])

    def test_malformed_passage_binding_cannot_supply_numeric_candidates(self):
        with self.store.connection() as c:c.execute("UPDATE passages SET offset='bad' WHERE document_id=?",(self.document,))
        self.refresh_pin()
        with self.assertRaises(storage.InvalidRecord):self.preview()

    def test_fact_count_limit_visible_without_claiming_complete_coverage(self):
        result=self.preview(limits=core.CandidateLimits(facts=1))
        self.assertEqual(len(result['facts']),1);self.assertIn('fact-count-limit',result['limitations'])
        self.assertIsNotNone(result['fingerprint']);self.assertFalse(result['coverage_complete'])

    def test_cumulative_verification_text_and_line_exhaustion_discards_all_facts(self):
        for values in [dict(read_limits=core.ReadLimits(rows=1)),dict(read_limits=core.ReadLimits(vm_steps=1)),
                       dict(read_limits=core.ReadLimits(value_bytes=100)),dict(read_limits=core.ReadLimits(original_bytes=1)),
                       dict(limits=core.CandidateLimits(page_bytes=10)),dict(limits=core.CandidateLimits(text_bytes=10)),
                       dict(limits=core.CandidateLimits(lines=1)),dict(limits=core.CandidateLimits(line_characters=8))]:
            with self.subTest(values=values):
                result=self.preview(**values)
                self.assertEqual(result['status'],'indeterminate');self.assertEqual(result['facts'],[])
                self.assertIsNone(result['fingerprint']);self.assertEqual(result['pages'],[])

    def test_unverified_ocr_is_not_native_candidate_evidence(self):
        with self.store.connection() as c:c.execute("UPDATE passages SET method='ocr' WHERE document_id=?",(self.document,))
        self.refresh_pin();result=self.preview()
        self.assertEqual(result['facts'],[]);self.assertIn('unverified-extraction-method',result['pages'][0]['limitations'])

    def test_real_restriction_then_reviewed_transcription_and_corrupt_image(self):
        restrictions=importlib.import_module(fixture.PACKAGE+'.source_limits')
        transcriptions=importlib.import_module(fixture.PACKAGE+'.transcriptions')
        values=self.synthetic_preview()
        self.apply_explicit(restrictions.queue_review(self.store,self.document,dict(values,action='restrict',reason='layout_relationships_unavailable')),restrictions.apply_review)
        self.refresh_pin();restricted=self.preview()
        self.assertEqual(restricted['facts'],[]);self.assertIn('original-image-only',restricted['pages'][0]['limitations'])
        self.assertNotIn(self.text,json.dumps(restricted))
        values=self.synthetic_preview()
        self.apply_explicit(transcriptions.queue_apply(self.store,self.document,dict(values,text='Empty arm: -2 in')),transcriptions.apply_review)
        self.refresh_pin();reviewed=self.preview()
        self.assertEqual(len(reviewed['facts']),1)
        self.assertEqual(reviewed['facts'][0]['method'],'reviewed-transcription')
        with self.store.connection() as c:c.execute("UPDATE ocr_preview_images SET image=? WHERE preview_id=?",(b'tampered',values['preview_id']))
        with self.assertRaises(storage.InvalidRecord):self.preview()

    def test_corrupt_review_anchor_is_not_ignored_with_recomputed_index(self):
        with self.store.connection() as c:c.execute('UPDATE documents SET extraction=? WHERE id=?',
            (json.dumps(dict(page_count=1,supplemental_ocr_reviews=['missing-review'])),self.document))
        self.refresh_pin()
        with self.assertRaises(storage.InvalidRecord):self.preview()

    def test_ocr_quantity_uses_actual_applied_review_provenance(self):
        ocr=importlib.import_module(fixture.PACKAGE+'.ocr')
        reviewed=importlib.import_module(fixture.PACKAGE+'.ocr_reviews')
        image=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5V8AAAAASUVORK5CYII=')
        image_sha=hashlib.sha256(image).hexdigest();index=self.store.index_identity(self.document)
        job=reviewed.queue_preview(self.store,self.document,dict(expected_sha256=self.sha,expected_index_identity=index,pages=[1],mode='normal'))
        claimed=self.store.claim_job('owned-explicit-lease')
        candidate=dict(source_sha256=self.sha,status='completed',engine='owned-synthetic',engine_version='1',mode='normal',
            pages=[dict(page=1,label='1',image_sha256=image_sha,fragments=[dict(id='owned_1',text='Empty arm: -3 in',offset=0,bbox=[0,0,1,1],confidence=99)])])
        with patch.object(ocr,'extract_selected',return_value=(candidate,{1:image})),self.store.job_scope(job['id'],'owned-explicit-lease'):
            result=reviewed.generate_preview(self.store,claimed)
        self.assertTrue(self.store.finish_job(job['id'],result,owner='owned-explicit-lease'))
        saved=reviewed.preview(self.store,self.document,result['preview_id'])
        request=dict(expected_sha256=self.sha,expected_index_identity=index,preview_id=saved['id'],
            preview_integrity_sha256=saved['integrity_sha256'],selections=[dict(page=1,fragment_id='owned_1')],
            reviewer='Owned fixture reviewer',attest_matches_image=True)
        self.apply_explicit(reviewed.queue_apply(self.store,self.document,request),reviewed.apply_review)
        self.refresh_pin();result=self.preview()
        facts=[f for f in result['facts'] if f['method']=='ocr']
        self.assertEqual(len(facts),1);self.assertEqual(facts[0]['canonical']['value'],-3)

    def test_mismatched_store_is_refused_and_snapshot_is_coherent(self):
        other=library.Store(Path(self.temp.name)/'other-owned')
        with self.assertRaises(storage.InvalidRecord):
            core.preview(other,self.catalog,self.type['id'],expected_revision=1,document_id=self.document,
                expected_sha256=self.sha,expected_index_identity=self.index)
        before=self.preview();original=self.store.index_identity;changed=False
        def concurrent(identifier,**values):
            nonlocal changed
            if isinstance(values.get('connection'),core._Reader) and not changed:
                changed=True
                with self.store.connection() as c:c.execute("UPDATE passages SET text=text||' later' WHERE document_id=?",(self.document,))
            return original(identifier,**values)
        with patch.object(self.store,'index_identity',side_effect=concurrent):self.assertEqual(self.preview(),before)
        self.assertTrue(changed)
        with self.assertRaises(storage.RecordConflict):self.preview()


if __name__=='__main__':unittest.main(verbosity=2)
