"""Owned real Store and review receipts; no model, worker, provider or normal data."""
from copy import deepcopy
import hashlib
import importlib
import json
from pathlib import Path
import socket
import sqlite3
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

APP=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(APP.parents[1]/'packages/shared-sdk/python'))
PACKAGE='owned_wb_library_cohort'
package=types.ModuleType(PACKAGE);package.__path__=[str(APP/'backend/app/services/aircraft_library')]
sys.modules[PACKAGE]=package
with patch.object(socket,'create_connection',side_effect=AssertionError('Forbidden network during import')):
    models=importlib.import_module(PACKAGE+'.weight_balance_models')
    storage=importlib.import_module(PACKAGE+'.weight_balance_catalog')
    library=importlib.import_module(PACKAGE+'.store')
    service=importlib.import_module(PACKAGE+'.weight_balance_sources')


class LibraryCohortTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.store=library.Store(Path(self.temp.name)/'owned')
        self.catalog=storage.Catalog(self.store.connection,models.validate_record)
        self.type=self.catalog.create('type',dict(icao='ZZ78'))
        self.config=self.catalog.create('configuration',dict(type_id=self.type['id'],name='Owned four-place configuration',
            variant='Owned variant',seat_count=4,datum_id='owned-datum',empty_weight_convention='basic-empty-includes-unusable'))
        self.config=self.review(self.config)
        self.metadata=library.metadata(dict(icao='ZZ78',title='Owned synthetic retained source',variant='Owned variant',revision='A'))
        self.document='doc_'+'7'*32
        self.data=b'%PDF-1.7\nOwned bytes only; no extraction claim\n'
        self.sha=hashlib.sha256(self.data).hexdigest()
        self.path=self.store.objects/(self.sha+'.pdf');self.path.write_bytes(self.data)
        with self.store.connection() as c:
            c.execute("INSERT INTO documents VALUES (?,?,?,?,?,'indexed',?,NULL)",
                (self.document,self.sha,'ZZ78',json.dumps(self.metadata),library.now(),json.dumps(dict(page_count=1))))
            c.execute("INSERT INTO passages(document_id,page,label,offset,text,method) VALUES (?,1,'1',0,?,'text')",
                      (self.document,'Owned synthetic data: empty weight 1000 lb; moment 10000 lb-in'))
        self.source=self.catalog.create('source',dict(title='Owned retained source association',source_kind='aircraft-document',
            document_id=self.document,document_sha256=self.sha,document_index_identity=self.store.index_identity(self.document),
            document_revision='A',page=1,icao='ZZ78',extraction_method='native-text'))
        self.source=self.review(self.source)
        self.observation=self.catalog.create('observation',dict(configuration_id=self.config['id'],configuration_revision=self.config['revision'],
            source_id=self.source['id'],sample_class='measured-aircraft',independent_sample_id='owned-airframe',
            datum_id='owned-datum',empty_weight_convention='basic-empty-includes-unusable',
            empty_weight_lb=1000,empty_position=dict(kind='moment',moment_lb_in=10000),observed_on='2026-01-01'))
        self.observation=self.review(self.observation)

    def review(self,row):
        current=self.catalog.get(row['id'],include_review_status=True)
        binding=current['review_candidate']
        return self.catalog.review(row['id'],expected_revision=current['revision'],
            expected_subject_sha256=binding['subject_sha256'],expected_references=binding['references'],
            reviewer='Owned fixture operator',method='source-review',note='Synthetic fixture assertion, not flight data')

    def derive(self,**kwargs):
        with patch.object(socket,'create_connection',side_effect=AssertionError('Forbidden network')), \
             patch.object(socket,'getaddrinfo',side_effect=AssertionError('Forbidden DNS')):
            return service.derive_library_cohort(self.store,self.catalog,self.config['id'],**kwargs)

    def update(self,row,**values):
        current=self.catalog.get(row['id'])
        return self.catalog.update(row['id'],dict(current['data'],**values),expected_revision=current['revision'])

    def assertExcluded(self,result,reason):
        self.assertEqual(result['empirical_sample_count'],0)
        self.assertIsNone(result['representative'])
        self.assertTrue(any(reason in r['reason'] for r in result['exclusions']),result)

    def rebind_document(self,**source_updates):
        self.source=self.review(self.update(self.source,
            document_index_identity=self.store.index_identity(self.document),**source_updates))
        self.observation=self.review(self.observation)

    def test_real_retained_library_and_issued_reviews_produce_planning_cohort(self):
        result=self.derive()
        self.assertEqual(result['status'],'empirical-mean')
        self.assertEqual(result['empirical_sample_count'],1)
        self.assertEqual(result['representative'],dict(weight=1000,moment=10000,cg=10))
        self.assertTrue(result['planning_only'])
        self.assertEqual(result['source_admissions'][0]['reason'],'retained-source-association-for-planning')
        self.assertEqual(len(result['record_admissions']),1)
        self.assertTrue(result['record_admissions'][0]['accepted'])

    def test_real_retained_document_copies_do_not_become_new_aircraft_via_labels(self):
        source=self.catalog.create('source',dict(self.source['data'],source_kind='manual-entry',lineage_id='claimed-different'))
        source=self.review(source)
        row=self.catalog.create('observation',dict(self.observation['data'],source_id=source['id'],independent_sample_id='claimed-second'))
        self.review(row)
        result=self.derive()
        self.assertEqual(result['empirical_sample_count'],1)
        self.assertEqual(len(result['source_admissions']),2)
        self.assertTrue(all(item['accepted'] for item in result['source_admissions']))

    def test_claimed_and_stale_reviews_cannot_supply_empirical_values(self):
        self.observation=self.update(self.observation,empty_weight_lb=1100)
        self.assertExcluded(self.derive(),'current-issued-review-required:observation')
        self.observation=self.review(self.observation)
        self.assertEqual(self.derive()['representative']['weight'],1100)
        metadata=dict(self.observation['data']['review']);metadata.pop('receipt_id');metadata.pop('subject_sha256')
        self.observation=self.update(self.observation,review=metadata)
        self.assertExcluded(self.derive(),'current-issued-review-required:observation')

    def test_changed_original_missing_original_and_symlink_refuse(self):
        self.path.write_bytes(b'changed')
        self.assertExcluded(self.derive(),'source-integrity-or-availability-refused')
        self.path.unlink()
        self.assertExcluded(self.derive(),'source-integrity-or-availability-refused')
        other=self.path.with_suffix('.other');other.write_bytes(self.data);self.path.symlink_to(other)
        self.assertExcluded(self.derive(),'source-integrity-or-availability-refused')

    def test_index_changes_without_catalog_write_invalidate_source_pins(self):
        before=self.derive()
        with self.store.connection() as c:c.execute("UPDATE passages SET text=text||' changed' WHERE document_id=?",(self.document,))
        result=self.derive()
        self.assertExcluded(result,'document-or-index-pin-mismatch')
        self.assertEqual(result['catalog_revision'],before['catalog_revision'])
        self.assertNotEqual(result['fingerprint'],before['fingerprint'])

    def test_exact_document_variant_type_revision_and_serial_applicability(self):
        for field,value,reason in [
            ('variant','Other variant','source-variant-applicability-mismatch'),
            ('icao','ZZ79','source-type-applicability-mismatch'),
            ('revision','B','source-document-revision-mismatch'),
            ('serial_applicability','100 through 200','source-serial-applicability-unresolved'),
            ('tails',['OWN-OTHER'],'source-tail-applicability-mismatch'),
        ]:
            with self.subTest(field=field):
                metadata=dict(self.metadata,**{field:value})
                with self.store.connection() as c:c.execute('UPDATE documents SET metadata=? WHERE id=?',(json.dumps(metadata),self.document))
                self.rebind_document()
                self.assertExcluded(self.derive(),reason)
        with self.store.connection() as c:c.execute('UPDATE documents SET metadata=? WHERE id=?',(json.dumps(self.metadata),self.document))
        self.rebind_document()
        self.assertEqual(self.derive()['empirical_sample_count'],1)

    def test_aircraft_document_requires_exact_tail_and_serial_then_accepts_match(self):
        metadata=dict(self.metadata,scope='aircraft',tails=['OWN-780'],serial_applicability='owned-serial-780')
        with self.store.connection() as c:
            c.execute('UPDATE documents SET metadata=? WHERE id=?',(json.dumps(metadata),self.document))
        self.rebind_document()
        self.assertExcluded(self.derive(),'source-tail-applicability-mismatch')
        tail=self.catalog.create('tail',dict(registration='OWN-780',serial_number='owned-serial-780',
            configuration_id=self.config['id'],configuration_revision=self.config['revision']))
        self.observation=self.review(self.update(self.observation,tail_id=tail['id']))
        self.assertEqual(self.derive()['empirical_sample_count'],1)
        self.update(tail,serial_number='other-serial')
        self.assertExcluded(self.derive(),'current-issued-review-required:observation')
        self.observation=self.review(self.observation)
        self.assertExcluded(self.derive(),'source-serial-applicability-unresolved')

    def test_linked_empty_record_needs_its_own_current_binding(self):
        tail=self.catalog.create('tail',dict(registration='OWN-780',configuration_id=self.config['id'],
            configuration_revision=self.config['revision']))
        empty=self.catalog.create('empty_record',dict(tail_id=tail['id'],configuration_id=self.config['id'],
            configuration_revision=self.config['revision'],datum_id='owned-datum',
            empty_weight_convention='basic-empty-includes-unusable',empty_weight_lb=1000,
            empty_position=dict(kind='moment',moment_lb_in=10000)))
        empty=self.review(empty)
        self.observation=self.review(self.update(self.observation,tail_id=tail['id'],empty_record_id=empty['id']))
        self.assertEqual(self.derive()['empirical_sample_count'],1)
        empty=self.update(empty,empty_weight_lb=1001)
        self.observation=self.review(self.observation)
        self.assertExcluded(self.derive(),'current-issued-review-required:empty_record')

    def test_replacement_during_hash_is_refused_even_if_read_bytes_matched(self):
        read=service.os.read
        changed=False
        def changing(descriptor,count):
            nonlocal changed
            data=read(descriptor,count)
            if data and not changed:
                changed=True
                self.path.write_bytes(self.data.replace(b'Owned',b'Other'))
            return data
        with patch.object(service.os,'read',side_effect=changing):
            self.assertExcluded(self.derive(),'source-integrity-or-availability-refused')
        self.assertTrue(changed)

    def test_missing_page_or_unknown_extraction_is_not_evidence(self):
        self.source=self.review(self.update(self.source,page=2));self.observation=self.review(self.observation)
        self.assertExcluded(self.derive(),'source-page-has-no-indexed-evidence')
        self.source=self.review(self.update(self.source,page=1,extraction_method='unknown'));self.observation=self.review(self.observation)
        self.assertExcluded(self.derive(),'source-page-method-or-restriction-refused')

    def test_ledger_anchor_corruption_cannot_be_ignored(self):
        with self.store.connection() as c:
            c.execute('UPDATE documents SET extraction=? WHERE id=?',
                      (json.dumps(dict(page_count=1,source_limit_reviews=['source_limit_missing'])),self.document))
        self.assertExcluded(self.derive(),'source-integrity-or-availability-refused')

    def test_manual_source_does_not_manufacture_empirical_sample(self):
        self.source=self.review(self.update(self.source,source_kind='manual-entry',document_id=None,
            document_sha256=None,document_index_identity=None,page=None,document_revision=None,extraction_method='manual-entry'))
        self.observation=self.review(self.observation)
        self.assertExcluded(self.derive(),'retained-document-required')
        self.observation=self.review(self.update(self.observation,sample_class='manual-assumption'))
        result=self.derive()
        self.assertEqual(result['empirical_sample_count'],0)
        self.assertEqual(result['status'],'references-available')
        self.assertEqual(result['references'][0]['basis'],'manual-assumption')

    def test_unbound_manual_estimate_is_excluded_even_without_source_ids(self):
        self.catalog.delete(self.observation['id'],expected_revision=self.observation['revision'])
        estimate=self.catalog.create('estimate',dict(configuration_id=self.config['id'],configuration_revision=self.config['revision'],
            name='Owned planning assumption',basis='manual-assumption',datum_id='owned-datum',
            empty_weight_convention='basic-empty-includes-unusable',empty_weight_lb=1234,
            empty_position=dict(kind='arm',arm_in=-2)))
        self.assertExcluded(self.derive(),'current-issued-review-required:estimate')
        estimate=self.review(estimate)
        result=self.derive()
        self.assertEqual(result['status'],'references-available')
        self.assertEqual(result['references'][0]['condition']['moment'],-2468)
        self.assertEqual(result['empirical_sample_count'],0)

    def test_budget_exhaustion_returns_indeterminate_with_no_values(self):
        for limits in [service.ReadLimits(rows=2),service.ReadLimits(sqlite_bytes=4096),
                       service.ReadLimits(original_bytes=1)]:
            with self.subTest(limits=limits):
                result=self.derive(limits=limits)
                self.assertEqual(result['status'],'indeterminate')
                self.assertIsNone(result['representative']);self.assertIsNone(result['fingerprint'])
                self.assertEqual(result['empirical_sample_count'],0)
                self.assertIsNone(result['fuel_burn_gph']['mean'])

    def test_no_generation_is_an_availability_refusal_not_an_invented_identity(self):
        for limits in [service.ReadLimits(vm_steps=1),service.ReadLimits(value_bytes=100),service.ReadLimits(rows=1)]:
            with self.subTest(limits=limits),self.assertRaises(storage.CatalogUnavailable):
                self.derive(limits=limits)

    def test_vm_budget_interrupts_real_multi_observation_graph(self):
        for i in range(12):
            self.catalog.create('observation',dict(self.observation['data'],independent_sample_id='owned-extra-'+str(i)))
        result=self.derive(limits=service.ReadLimits(vm_steps=2000))
        self.assertEqual(result['status'],'indeterminate')
        self.assertIsNone(result['representative']);self.assertIsNone(result['fingerprint'])

    def test_new_document_budget_exhaustion_discards_previously_admitted_sample(self):
        document='doc_'+'8'*32
        data=self.data+b'second document'
        digest=hashlib.sha256(data).hexdigest()
        (self.store.objects/(digest+'.pdf')).write_bytes(data)
        with self.store.connection() as c:
            c.execute("INSERT INTO documents VALUES (?,?,?,?,?,'indexed',?,NULL)",
                (document,digest,'ZZ78',json.dumps(self.metadata),library.now(),json.dumps(dict(page_count=1))))
            c.execute("INSERT INTO passages(document_id,page,label,offset,text,method) VALUES (?,1,'1',0,?,'text')",
                (document,'Owned second synthetic source'))
        source=self.catalog.create('source',dict(self.source['data'],title='Owned second source',document_id=document,
            document_sha256=digest,document_index_identity=self.store.index_identity(document)))
        source=self.review(source)
        observation=self.catalog.create('observation',dict(self.observation['data'],source_id=source['id'],
            independent_sample_id='owned-second',empty_weight_lb=1200))
        self.review(observation)
        self.assertEqual(self.derive()['empirical_sample_count'],2)
        for limits in [service.ReadLimits(documents=1),service.ReadLimits(original_bytes=len(data))]:
            with self.subTest(limits=limits):
                result=self.derive(limits=limits)
                self.assertEqual(result['status'],'indeterminate')
                self.assertEqual(result['source_admissions'],[])
                self.assertEqual(result['record_admissions'],[])
                self.assertEqual(result['empirical_sample_count'],0)
                self.assertIsNone(result['fingerprint'])

    def test_library_and_catalog_share_snapshot_during_concurrent_document_commit(self):
        before=self.derive()
        original=self.store.index_identity
        changed=False
        def concurrent(identifier,*,connection=None):
            nonlocal changed
            if isinstance(connection,service._Reader) and not changed:
                changed=True
                with self.store.connection() as writer:
                    writer.execute("UPDATE passages SET text=text||' later' WHERE document_id=?",(self.document,))
            return original(identifier,connection=connection)
        with patch.object(self.store,'index_identity',side_effect=concurrent):
            during=self.derive()
        self.assertTrue(changed)
        self.assertEqual(during,before)
        self.assertExcluded(self.derive(),'document-or-index-pin-mismatch')

    def synthetic_preview(self):
        # Only the OCR producer is synthetic. Preview persistence, job lease,
        # review/image hashes, limitation and transcription ledgers are actual.
        import base64
        ocr=importlib.import_module(PACKAGE+'.ocr')
        reviewed=importlib.import_module(PACKAGE+'.ocr_reviews')
        image=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5V8AAAAASUVORK5CYII=')
        image_sha=hashlib.sha256(image).hexdigest()
        index=self.store.index_identity(self.document)
        job=reviewed.queue_preview(self.store,self.document,dict(expected_sha256=self.sha,expected_index_identity=index,pages=[1],mode='normal'))
        claimed=self.store.claim_job('owned-explicit-lease')
        self.assertEqual(claimed['id'],job['id'])
        candidate=dict(source_sha256=self.sha,status='completed',pages=[dict(page=1,label='1',image_sha256=image_sha,fragments=[])])
        with patch.object(ocr,'extract_selected',return_value=(candidate,{1:image})), self.store.job_scope(job['id'],'owned-explicit-lease'):
            result=reviewed.generate_preview(self.store,claimed)
        self.assertTrue(self.store.finish_job(job['id'],result,owner='owned-explicit-lease'))
        preview=reviewed.preview(self.store,self.document,result['preview_id'])
        return dict(expected_sha256=self.sha,expected_index_identity=index,preview_id=preview['id'],
            preview_integrity_sha256=preview['integrity_sha256'],page=1,image_sha256=image_sha,
            reviewer='Owned fixture operator',attest_matches_image=True)

    def apply_explicit(self,job,operation):
        claimed=self.store.claim_job('owned-explicit-lease')
        self.assertEqual(claimed['id'],job['id'])
        with self.store.job_scope(job['id'],'owned-explicit-lease'):
            result=operation(self.store,claimed)
        self.assertTrue(self.store.finish_job(job['id'],result,owner='owned-explicit-lease'))
        return result

    def test_real_restriction_and_transcription_ledgers_control_eligibility(self):
        restrictions=importlib.import_module(PACKAGE+'.source_limits')
        transcriptions=importlib.import_module(PACKAGE+'.transcriptions')
        values=self.synthetic_preview()
        job=restrictions.queue_review(self.store,self.document,dict(values,action='restrict',reason='layout_relationships_unavailable'))
        self.apply_explicit(job,restrictions.apply_review)
        self.rebind_document()
        self.assertExcluded(self.derive(),'source-page-method-or-restriction-refused')
        values=self.synthetic_preview()
        job=transcriptions.queue_apply(self.store,self.document,dict(values,text='Owned empty mass 1000 lb, moment 10000 lb-in'))
        self.apply_explicit(job,transcriptions.apply_review)
        self.rebind_document(extraction_method='reviewed-transcription')
        result=self.derive()
        self.assertEqual(result['empirical_sample_count'],1)
        with self.store.connection() as c:
            c.execute("UPDATE ocr_preview_images SET image=? WHERE preview_id=?",(b'tampered',values['preview_id']))
        self.assertExcluded(self.derive(),'source-integrity-or-availability-refused')

    def test_failed_database_acquisition_is_a_service_availability_refusal(self):
        with patch.object(library.sqlite3,'connect',side_effect=sqlite3.OperationalError('Owned unavailable database')):
            with self.assertRaises(storage.CatalogUnavailable):
                self.derive()

    def test_mismatched_store_is_refused_before_read(self):
        other=library.Store(Path(self.temp.name)/'other-owned')
        with self.assertRaises(storage.InvalidRecord):
            service.derive_library_cohort(other,self.catalog,self.config['id'])

    def test_read_limits_cannot_raise_ceilings_or_accept_boolean(self):
        for key in vars(service.ReadLimits()):
            for value in [True,0,-1,getattr(service.ReadLimits(),key)+1]:
                with self.subTest(key=key,value=value),self.assertRaises(ValueError):
                    service.ReadLimits(**{key:value})


if __name__=='__main__':unittest.main(verbosity=2)
